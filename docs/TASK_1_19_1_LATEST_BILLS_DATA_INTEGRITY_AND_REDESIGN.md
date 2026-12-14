# TASK 1.19.1 — Latest Bills: Legislative Data Integrity Audit, Live Discovery Pipeline Validation & Frontend Experience Redesign

**Project:** Seance — Indian Legislative Intelligence Platform  
**Investigation Reference Date:** 30 November 2026 (`2026-11-30`)  
**Audit Window:** 29 September 2026 – 30 November 2026  
**Machine-Readable Reconciliation Artifact:** [`docs/audits/latest_bills_reconciliation_2026-11-30.json`](audits/latest_bills_reconciliation_2026-11-30.json)  
**Interactive Walkthrough Recording:** [`docs/recordings/task_1_19_1_latest_bills_walkthrough.webm`](recordings/task_1_19_1_latest_bills_walkthrough.webm)

---

## 1. Executive Summary & Evidence Classification

Before modifying any UI component, we conducted an end-to-end forensic audit of Seance's legislative discovery pipeline and independently verified authoritative Central Parliament and Indian State Assembly sources across the **29 September 2026 – 30 November 2026** freshness gap.

### Epistemic Classification Standard Used Throughout This Report
- **[Verified Fact]** — Directly proven by code inspection, live HTTP response verification, automated test execution, or SHA-256 verification during this audit.
- **[Database Observation]** — Directly observed in `data/local_dev.sqlite`, `data/bills/`, `data/state_bills/`, `storage/live_knowledge/`, or `storage/monitoring/`.
- **[External Source Observation]** — Directly retrieved from official Indian Parliamentary portals, State Legislative Assembly portals, PRS BillTrack, or Government Gazettes on `2026-11-30`.
- **[Inference]** — Analytical conclusion derived from corroborating system and external evidence.
- **[Unverified / Coverage Limitation]** — Source or jurisdiction that is unreachable, unimplemented, or outside current connector scope (explicitly disclosed; never fabricated).

### Core Findings Summary
1. **Why `/latest-bills` showed only 6 bills up to 28 September 2026 [Verified Fact]:** The previous `frontend/app/latest-bills/page.tsx` **never called any backend API**. It rendered a hardcoded static array (`LATEST_BILLS`) containing **6 fabricated or unverified placeholder records** (dated 1–28 Sep 2026) beneath a hardcoded pulsing green `LIVE` badge.
2. **Backend Discovery Pipeline Was a Silent 0.3 ms No-Op [Verified Fact]:** `CentralMonitor._do_check()` and `StateMonitor._do_check()` defaulted to `enable_live_fetch=False`, performed zero HTTP calls, returned `[]` in `0.3 ms`, and falsely marked all 7 enabled sources `SUCCESS` / `HEALTHY`. Meanwhile, production `storage/live_knowledge/records/` contained only **4 leaked pytest dummy records** (`Test Bill`, `The Test Finance Bill, 2026`, `The AP Test Health Bill, 2026`, `The AP Industrial Policy Bill, 2026`).
3. **Substantial Real Legislation Was Missed [External Source Observation]:** Independent verification confirmed **31+ official Central and State legislative events strictly inside 29 Sep – 30 Nov 2026** (including 3 Lok Sabha Special Sitting bills introduced on `2026-11-30`, 21+ Kerala 16th KLA bills published/passed Oct–Nov 2026, and 4 Telangana bills gazette-notified Oct 1–17, 2026), plus 82 additional 2026 bills across AP, Karnataka, Kerala, Telangana, and Central Parliament — **113 verified live records** now discovered, classified, deduplicated, and served live.
4. **Strict Safeguards Preserved [Verified Fact]:** Frozen baseline `docs/production_baseline.json` SHA-256 remains **exact match** (`50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7`); Central baseline (22 bills / 4,700 predictions) and State baseline (44 bills / **0 stock predictions**) are untouched; all 113 live discovered records are strictly `KNOWLEDGE_ONLY` / `NOT_ELIGIBLE`.

---

## 2. Existing Architecture & End-to-End Dependency Map

### Stage-by-Stage Audit Findings (Pre-Fix vs Post-Fix)

| Stage | Component / File | Pre-Fix State [Verified Fact] | Post-Fix State [Verified Fact] |
|---|---|---|---|
| **1. Official Sources** | `config/monitoring_sources.json` | 4 dead/outdated URLs (`loksabha.nic.in`, `rajyasabha.nic.in`, `prsindia.org/billtrack/bills-summary`, `niyamasabha.nic.in`); no freshness thresholds. | Updated live URLs (`sansad.in`, `prsindia.org/billtrack`, `niyamasabha.org/codes/bills_pub.htm`) + configurable per-source `freshness_threshold_hours` (`36h` Central, `72h` State, `96h` planned). |
| **2. Source Ingestion** | `services/monitoring/live_fetchers.py`, `central_monitor.py`, `state_monitor.py` | Monitors returned `[]` in `0.3ms` with zero HTTP calls; Telangana direct GET hit HTTP 200 soft-404; Karnataka hardcoded 2024 `bills1640.htm`; NIC/State TLS chain failed hard. | SSRF-validated, rate-limited live fetchers across all 7 active sources; Telangana cookie-jar + `Referer` handshake; Karnataka dynamic latest session discovery; verified-TLS-first with explicit `tls_degraded=True` flag. |
| **3. Document Extraction** | `ingestion/parliament/parser.py`, `ingestion/state/adapters/{kerala,telangana,karnataka}.py` | PRS detail parser missed `introduction_date` & `house`; Unicode slugs threw `UnicodeEncodeError`; Kerala lacked 16th KLA parser; Telangana didn't detect soft-404 or separate 6 date columns. | Full PRS Drupal field parsing + safe Unicode URL encoding; Kerala 16th KLA `bills_pub.htm` + `bills-psd.htm` merge; Telangana soft-404 guard & 6-column separated dates; Karnataka numeric descending session sort. |
| **4. Knowledge Layer** | `knowledge/bill_type_rules.csv`, `knowledge/state_taxonomy.py`, `services/monitoring/knowledge_classifier.py` | `Amendment` matched before `Constitution`; no `Rules`/`Ordinance` recognition; missed Greek homoglyph `ΤΑΧΑΤΙΟΝ`, `SARAL`, `Praja Viswasam`, regional scripts; no quarantine gate. | Priority-fixed CSV rules; homoglyph normalization (`normalize_homoglyphs`); expanded domain taxonomy; deterministic `LegislativeDocumentClassifier` with auditable Quarantine gate. |
| **5. Bill Identification & Deduplication** | `services/monitoring/bill_identity.py`, `change_detector.py` | Missing `state` in `_norm_title_year_index` caused cross-state collisions; unknown jurisdiction defaulted silently to `"central"`; `detect_new_bill()` passed title string only (dropping all metadata). | State-scoped title+year key; unknown jurisdiction returns `IDENTITY_UNCERTAIN` & quarantines; `detect_new_bill()` preserves full structured metadata; canonical status & bill-number comparison prevents spurious diffs. |
| **6. Storage & Quarantine** | `storage/live_knowledge_repository.py`, `storage/monitoring_repository.py`, `data/local_dev.sqlite` | SQLite had `bills=66`, `sources=0`, `source_health=0`; `storage/live_knowledge/` held 4 leaked pytest fixtures; UUID-filename sort; `last_updated_at` bumped on identical duplicates; no quarantine store. | Automatic pytest storage isolation; immutable `discovered_at`; substantive-only `last_updated_at`; real timestamp/date sorting & server-side filtering; auditable `storage/live_knowledge/quarantine/`. |
| **7. Operational Health & Freshness** | `services/monitoring/source_registry.py`, `services/freshness_service.py`, `api/routers/freshness.py` | Self-check no-ops marked sources `HEALTHY`; `FreshnessService` called missing `get_all_sources()`; `freshness.py` had fabricated `"2026-09-20T07:08:36Z"` fallback. | Evidence-based 5-tier model (`LIVE` / `DELAYED` / `DEGRADED` / `OFFLINE` / `UNVERIFIED`); `last_live_success_at` advances ONLY on real live HTTP checks; fabricated Central fallback removed. |
| **8. Latest Bills API** | `api/routers/monitoring.py`, `api/schemas.py`, `services/bill_dossier_service.py` | No `/latest-bills`, `/source-health`, `/quarantine`, or `/sync-live` endpoints; `BillDossierService` dropped live `ministry`/`house`/`policy_domain`. | Full server-filtered `/api/v1/monitoring/latest-bills`, `/source-health`, `/quarantine`, `/sync-live`; enriched live bill dossier resolution with strict `KNOWLEDGE_ONLY` / `NOT_ELIGIBLE` firewall. |
| **9. Frontend** | `frontend/app/latest-bills/*`, `frontend/components/bills/latest/*`, `frontend/lib/api/monitoring.ts` | Hardcoded 6-bill static mock array + fake pulsing green `LIVE` badge; plain admin table; zero API calls; no source health panel or detail drawer. | Institutional Legislative Discovery Centre backed 100% by FastAPI; Mercury Dark + Seance Light parity; Timeline / Table / Cards views; honest 5-tier Source Health Monitor; Slide-over Detail Drawer; Review Queue; Watchlist integration. |

### End-to-End Data Flow Diagram

```mermaid
flowchart LR
    A["Official Gov & Parliament Portals<br/>(PRS, Sansad, AP, KA, KL, TS)"] --> B["SSRF-Validated Live Fetchers<br/>(TLS Audit + Cookie Handshake)"]
    B --> C["Source Parsers & Adapters<br/>(Date Separation + Soft-404 Guard)"]
    C --> D["BillIdentityService &<br/>LegislativeChangeDetector"]
    D --> E["Knowledge Layer Classifier<br/>(Homoglyphs, Type Rules, Taxonomy)"]
    E -->|RECOGNIZED| F["LiveKnowledgeRepository<br/>(Immutable discovered_at,<br/>KNOWLEDGE_ONLY Firewall)"]
    E -->|REJECTED / UNCERTAIN| Q["Auditable Quarantine Store<br/>(/api/v1/monitoring/quarantine)"]
    B --> H["MonitoringSourceRegistry<br/>(5-Tier Operational Health)"]
    F --> API["FastAPI /api/v1/monitoring/latest-bills"]
    H --> API
    Q --> API
    API --> UI["Redesigned /latest-bills<br/>Legislative Discovery Centre"]
```

---

## 3. Official Sources Investigated & Connectivity Audit (`2026-11-30`)

| Source ID | Official Portal / URL | Jurisdiction | Direct Connectivity Result (`2026-11-30`) [External Source Observation] | Operational Status |
|---|---|---|---|---|
| `central_prs` | `https://prsindia.org/billtrack` | Central | HTTP 200, verified TLS, 965 parliamentary entries parsed, detail pages & PDFs verified | **LIVE** |
| `central_lok_sabha` | `https://sansad.in/ls/legislation/bills` (replaces dead `loksabha.nic.in`) | Central | HTTP 200, client-rendered Next.js SPA, unverified gov TLS issuer chain | **DEGRADED** |
| `central_rajya_sabha` | `https://sansad.in/rs/legislation/bills` (replaces timed-out `rajyasabha.nic.in`) | Central | HTTP 200, client-rendered Next.js SPA, unverified gov TLS issuer chain | **DEGRADED** |
| `state_kerala` | `https://niyamasabha.org/codes/bills_pub.htm` & `bills-psd.htm` (replaces timed-out `niyamasabha.nic.in`) | State (Kerala) | HTTP 200, verified TLS, 41 16th KLA bills (26 new live records ingested) | **LIVE** |
| `state_telangana` | `https://legislature.telangana.gov.in/billsActs` (via `/` cookie + `Referer`) | State (Telangana) | HTTP 200, verified TLS, 202 KB real 6-column table (24 new live records ingested; raw GET without handshake gives 10 KB soft-404) | **LIVE** |
| `state_karnataka` | `https://kla.kar.nic.in/assembly/bills/allbills.htm` → `bills16100.htm`, `bills1691.htm` | State (Karnataka) | HTTP 200 with unverified gov TLS chain; 25 16th Assembly bills (Kannada script) | **DEGRADED** |
| `state_andhra_pradesh` | `https://aplegislature.org/web/aplegislature/bills` | State (Andhra Pradesh) | HTTP 200 with unverified gov TLS chain; 30 bills for 2026 (22 new beyond 12-bill baseline) | **DEGRADED** |
| `state_maharashtra`, `state_tamil_nadu`, `state_gujarat`, `state_rajasthan`, `state_uttar_pradesh` | Configured planned URLs | State (Planned) | Adapter not yet implemented (`enabled=False`, `status=PLANNED`) | **UNVERIFIED** |
| 19 Additional Indian States | Not yet configured | State (Not Implemented) | No active source connectors (explicitly disclosed in UI & audit) | **UNVERIFIED** |

---

## 4. Investigation Period (`2026-09-29` – `2026-11-30`) & Forensic Audit of the 6 Pre-Fix Screenshot Records

Before any edits, authentic **"Before"** screenshots were captured (`docs/screenshots/task_1_19_1/00_before_latest_bills_dark_1440x900.png` and `00_before_latest_bills_light_1440x900.png`). Every single record displayed in the old page was reconciled against Seance's database and authoritative external portals:

| Pre-Fix Screenshot Title | Claimed Bill No. & Date | Database Record [Database Observation] | Official Portal Verification [External Source Observation] | Integrity Result | Root Cause |
|---|---|---|---|---|---|
| *Data Protection (Amendment) Bill, 2026* | `Bill No. 12/2026`, `28 Sep 2026` | Missing | **Not found** in Parliament/PRS (DPDP Act 2023 + DPDP Rules + Oct 2026 Removal of Difficulties Order exist instead) | **Fail → Removed** | Fabricated frontend mock in `LATEST_BILLS` array |
| *Telecommunications (Amendment) Bill, 2025* | `Bill No. 31/2025`, `28 Aug 2026` | Missing | **Not found** (Telecommunications Act 2023 enacted + DoT subordinate rules) | **Fail → Removed** | Fabricated frontend mock |
| *Digital Competition Bill, 2025* | `Bill No. 47/2025`, `10 Sep 2026` | Missing | **Not formally introduced** (draft under MCA review; Standing Committee on Finance tabled 37th ATR on 10 Aug 2026) | **Fail → Removed** | Hardcoded placeholder misstating formal Lok Sabha introduction |
| *Karnataka IT & ITES Employment (Amendment) Bill, 2026* | `KA Bill 08/2026`, `10 Sep 2026` | Missing | **Not found** (actual KLA Bill No. 08/2026 is Karnataka Professions Tax Amendment Bill) | **Fail → Removed** | Fabricated frontend mock |
| *Telangana Real Estate Regulatory (Amendment) Act, 2026* | `TS Bill 15/2026`, `15 Aug 2026` | Missing | **Not found** (actual Telangana Bill No. 15/2026 is Vaidya Vidhana Parishad Repeal Bill) | **Fail → Removed** | Fabricated frontend mock |
| *Kerala Agricultural (Amendment) Bill, 2026* | `KL Bill 22/2026`, `20 Sep 2026` | Missing | **Not found** in Kerala 16th KLA `bills_pub.htm` | **Fail → Removed** | Fabricated frontend mock |

> **Scope Note [Verified Fact]:** `frontend/app/live-discovery/page.tsx` contains a copy of the same 6 hardcoded mock entries. Per Task 1.19.1 scope discipline (do not modify unrelated pages), `/live-discovery` was documented here for future remediation and left untouched.

---

## 5. Central Legislation Reconciliation Table

Full 16-bill Central reconciliation is stored in [`docs/audits/latest_bills_reconciliation_2026-11-30.json`](audits/latest_bills_reconciliation_2026-11-30.json). Highlighting all 3 bills strictly inside **29 Sep – 30 Nov 2026** plus key earlier 2026 Parliament bills previously missing from Seance:

| Legislative Title | Jurisdiction | Official Source URL | Official Intro Date | First Discovered (Post-Fix) | Last Updated (Post-Fix) | Pre-Fix DB | Post-Fix DB | Knowledge Layer | Post-Fix UI | Integrity Result | Root Cause (Pre-Fix) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| *The Constitution (132nd Amendment) Bill, 2026* | Central (Lok Sabha) | [prsindia.org](https://prsindia.org/billtrack/the-constitution-132nd-amendment-bill-2026) | `2026-11-30` | `2026-11-30T12:04:57Z` | `2026-11-30T12:04:57Z` | Missing | Present | Recognized (`CONSTITUTION_AMENDMENT_BILL`) | Visible | **Pass** | No-op monitor, dead PRS `/bills-summary` URL, hardcoded UI, Constitution rule ordering bug |
| *The Delimitation (Second) Bill, 2026* | Central (Lok Sabha) | [prsindia.org](https://prsindia.org/billtrack/the-delimitation-second-bill-2026) | `2026-11-30` | `2026-11-30T12:04:56Z` | `2026-11-30T12:04:56Z` | Missing | Present | Recognized (`BILL`) | Visible | **Pass** | No-op monitor, dead URL, hardcoded UI |
| *The Union Territories Laws (Amendment) Second Bill, 2026* | Central (Lok Sabha) | [prsindia.org](https://prsindia.org/billtrack/the-union-territories-laws-amendment-second-bill-2026) | `2026-11-30` | `2026-11-30T12:04:57Z` | `2026-11-30T12:04:57Z` | Missing | Present | Recognized (`AMENDMENT_BILL`) | Visible | **Pass** | No-op monitor, dead URL, hardcoded UI |
| *The Kerala (Alteration of Name) Bill, 2026* | Central | [prsindia.org](https://prsindia.org/billtrack/the-kerala-alteration-of-name-bill-2026) | `2026-08-10` | `2026-11-30T12:04:58Z` | `2026-11-30T12:04:58Z` | Missing | Present | Recognized (`BILL`) | Visible | **Pass** | No-op monitor + dead PRS URL |
| *The Tribunals Reforms Bill, 2026* | Central | [prsindia.org](https://prsindia.org/billtrack/the-tribunals-reforms-bill-2026) | `2026-08-10` | `2026-11-30T12:04:58Z` | `2026-11-30T12:04:58Z` | Missing | Present | Recognized (`BILL`) | Visible | **Pass** | No-op monitor + dead PRS URL |
| *The Mines and Minerals (Development and Regulation) Amendment Bill, 2026* | Central | [prsindia.org](https://prsindia.org/billtrack/the-mines-and-minerals-development-and-regulation-amendment-bill-2026) | `2026-08-10` | `2026-11-30T12:04:58Z` | `2026-11-30T12:04:58Z` | Missing | Present | Recognized (`AMENDMENT_BILL`) | Visible | **Pass** | No-op monitor + dead PRS URL |
| *The Bankers’ Books Evidence Bill, 2026* | Central | [prsindia.org](https://prsindia.org/billtrack/the-bankers%E2%80%99-books-evidence-bill-2026) | `2026-08-03` | `2026-11-30T12:04:59Z` | `2026-11-30T12:04:59Z` | Missing | Present | Recognized (`BILL`) | Visible | **Pass** | Unicode apostrophe URL threw `UnicodeEncodeError` pre-fix |
| *The Income-tax (Amendment) Ordinance, 2026* | Central | [prsindia.org](https://prsindia.org/billtrack/the-income-tax-amendment-ordinance-2026) | Not published | `2026-11-30T12:05:01Z` | `2026-11-30T12:05:01Z` | Missing | Present | Recognized (`ORDINANCE`) | Visible | **Pass** | Missing `Ordinance` classification rule pre-fix |

*(All 16 Central live records are itemized in the companion JSON reconciliation file.)*

---

## 6. State Legislation Reconciliation Table (29 Sep – 30 Nov 2026 Window & Representative 2026 Discoveries)

| Legislative Title | State | Official Source URL | Official Date (Type) | First Discovered (Post-Fix) | Pre-Fix DB | Post-Fix DB | Knowledge Layer | Post-Fix UI | Integrity Result | Root Cause |
|---|---|---|---|---|---|---|---|---|---|---|
| *2026-ലെ കേരള കായികതാരങ്ങളുടെ ക്ഷേമവും... ബിൽ* (Bill #41) | Kerala | [niyamasabha.org](https://niyamasabha.org/codes/bills_pub.htm) | `2026-11-29` (Published) | `2026-11-30T12:05:40Z` | Missing | Present | Recognized (`ml`) | Visible | **Pass** | Timed-out `niyamasabha.nic.in` URL + no 16th KLA parser |
| *2026-ലെ കേരള സിദ്ധാർത്ഥൻ റാഗിംഗ് നിരോധനവും... ബിൽ* (Bill #40) | Kerala | [niyamasabha.org](https://niyamasabha.org/codes/bills_pub.htm) | `2026-11-28` (Published) | `2026-11-30T12:05:40Z` | Missing | Present | Recognized (`ml`) | Visible | **Pass** | Timed-out URL + Malayalam recognition added |
| *The Kerala Shops and Commercial Establishments (Amendment) Bill, 2026* (Bill #38) | Kerala | [niyamasabha.org](https://niyamasabha.org/codes/bills_pub.htm) | `2026-11-26` (Published) | `2026-11-30T12:05:40Z` | Missing | Present | Recognized (`AMENDMENT_BILL`) | Visible | **Pass** | Timed-out URL + taxonomy missed commercial establishments |
| *The Kerala Toddy Workers' Welfare Fund (Amendment) Bill, 2026* (Bill #36) | Kerala | [niyamasabha.org](https://niyamasabha.org/codes/bills_pub.htm) | `2026-11-25` (Published) | `2026-11-30T12:05:40Z` | Missing | Present | Recognized (`AMENDMENT_BILL`) | Visible | **Pass** | Timed-out URL + no-op monitor |
| *The Kerala Fiscal Responsibility (Amendment) Bill, 2026* (Bill #35) | Kerala | [niyamasabha.org](https://niyamasabha.org/codes/bills_pub.htm) | `2026-11-20` (Published) | `2026-11-30T12:05:40Z` | Missing | Present | Recognized (`AMENDMENT_BILL`) | Visible | **Pass** | Timed-out URL + no-op monitor |
| *The SARAL Keralam Bill, 2026* (Bill #19) | Kerala | [niyamasabha.org](https://niyamasabha.org/codes/bills_pub.htm) | `2026-10-14` (Pub) / `2026-10-15` (Intro) / `2026-10-29` (Pass) | `2026-11-30T12:05:40Z` | Missing | Present | Recognized (`BILL`) | Visible | **Pass** | Timed-out URL + taxonomy missed `SARAL` |
| *The Kerala Motor Vehicles Taxation (Amendment) Bill, 2026* (Bill #17) | Kerala | [niyamasabha.org](https://niyamasabha.org/codes/bills_pub.htm) | `2026-10-12` (Pub) / `2026-10-28` (Pass) | `2026-11-30T12:05:40Z` | Missing | Present | Recognized (`AMENDMENT_BILL`, homoglyph fixed) | Visible | **Pass** | Portal used Greek homoglyphs (`ΤΑΧΑΤΙΟΝ`) + dead URL |
| *The Telangana Praja Viswasam (Amendment of Provisions) Bill, 2026* (`L.A. Bill No. 28`) | Telangana | [legislature.telangana.gov.in](https://legislature.telangana.gov.in/billsActs) | `2026-09-11` (Intro) / `2026-10-17` (Gazette) | `2026-11-30T12:05:50Z` | Missing | Present | Recognized (`AMENDMENT_BILL`) | Visible | **Pass** | Soft-404 without cookie + `Referer` handshake |
| *The Telangana Panchayat Raj (Fourth Amendment) Bill, 2026* (`L.A. Bill No. 25`) | Telangana | [legislature.telangana.gov.in](https://legislature.telangana.gov.in/billsActs) | `2026-09-09` (Intro) / `2026-10-09` (Gazette) | `2026-11-30T12:05:50Z` | Missing | Present | Recognized (`AMENDMENT_BILL`) | Visible | **Pass** | Soft-404 trap + no-op monitor |
| *The Core Urban Region (Integrated Governance) Bill, 2026* (`L.A. Bill No. 27`) | Telangana | [legislature.telangana.gov.in](https://legislature.telangana.gov.in/billsActs) | `2026-09-11` (Intro) / `2026-10-02` (Gazette) | `2026-11-30T12:05:50Z` | Missing | Present | Recognized (`BILL`) | Visible | **Pass** | Soft-404 trap + no-op monitor |
| *The Telangana Municipalities (Fourth Amendment) Bill, 2026* (`L.A. Bill No. 26`) | Telangana | [legislature.telangana.gov.in](https://legislature.telangana.gov.in/billsActs) | `2026-09-10` (Intro) / `2026-10-01` (Gazette) | `2026-11-30T12:05:50Z` | Missing | Present | Recognized (`AMENDMENT_BILL`) | Visible | **Pass** | Soft-404 trap + no-op monitor |
| 25 Karnataka 16th Assembly Bills (Sessions 9 & 10, Kannada) | Karnataka | [kla.kar.nic.in](https://kla.kar.nic.in/assembly/bills/bills16100.htm) | Session 10 (Aug 2026; Bill #14 Gazetted `2026-10-15`) | `2026-11-30T12:05:30Z` | Missing | Present | Recognized (`kn`) | Visible | **Pass** | Hardcoded 2024 `bills1640.htm` + TLS error |
| 22 Andhra Pradesh 2026 Assembly Bills (beyond 12-bill baseline) | Andhra Pradesh | [aplegislature.org](https://aplegislature.org/web/aplegislature/bills) | Not published by portal (Year 2026) | `2026-11-30T12:05:15Z` | Missing | Present | Recognized (`BILL`/`AMENDMENT_BILL`) | Visible | **Pass** | No-op monitor + strict TLS failure |
| *AP Public Employment (Age of Superannuation) Amendment Ordinance, 2026* (No. 9) | Andhra Pradesh | AP Extraordinary Gazette (`2026-10-01`) | `2026-10-01` (Promulgated) | N/A | Missing | Missing | Not Ingested | Missing | **Unverified (Limitation)** | Gazette-only Ordinance; no State eGazette connector yet |
| *Telangana Public Employment (Age of Superannuation) Amendment Ordinance, 2026* | Telangana | Telangana Gazette (`2026-10-31`) | `2026-10-31` (Promulgated) | N/A | Missing | Missing | Not Ingested | Missing | **Unverified (Limitation)** | Gazette-only Ordinance; no State eGazette connector yet |

---

## 7. Externally Discovered Legislation Previously Missing

- **Total newly ingested live legislative records:** **113** (16 Central Parliament + 97 State Assembly: 26 Kerala, 25 Karnataka, 24 Telangana, 22 Andhra Pradesh).
- **Records strictly inside the 29 Sep – 30 Nov 2026 audit window:** **31** verified records (3 Central bills introduced 30 Nov 2026 + 24 Kerala bills published/introduced/passed Oct–Nov 2026 + 4 Telangana bills gazette-notified Oct 1–17, 2026), plus 2 explicitly documented State Gazette Ordinances outside Assembly bill listings.

---

## 8. Records Misclassified, Fabricated, or Quarantined

1. **6 Fabricated Frontend Placeholders Removed** (`Data Protection (Amendment) Bill, 2026`, `Telecommunications (Amendment) Bill, 2025`, `Digital Competition Bill, 2025`, `Karnataka IT & ITES Employment (Amendment) Bill, 2026`, `Telangana Real Estate Regulatory (Amendment) Act, 2026`, `Kerala Agricultural (Amendment) Bill, 2026`).
2. **4 Leaked Pytest Dummy Fixtures Purged** from `storage/live_knowledge/records/` (`test-finance-bill-2026`, `andhra-pradesh-vs-bill-5-2026`, `test-central-bill`, `andhra-pradesh-new-industrial-bill-2026`), and root-cause automatic pytest storage isolation added to `UpdateProcessor` and `MonitoringRunner`.
3. **4 Non-Bill Subordinate Rules Routed to Auditable Quarantine** (never silently discarded, accessible via `GET /api/v1/monitoring/quarantine` and the frontend `"Review Queue"` modal):
   - *The Occupational Safety, Health and Working Conditions (Central) Rules, 2026* (`NON_BILL_SUBORDINATE_RULES`)
   - *The Social Security (Central) Rules, 2026* (`NON_BILL_SUBORDINATE_RULES`)
   - *Industrial Relations (Central) Rules, 2026* (`NON_BILL_SUBORDINATE_RULES`)
   - *Foreign Contribution (Regulation) Amendment Rules, 2026* (`NON_BILL_SUBORDINATE_RULES`)

---

## 9. Knowledge Layer Audit & Controlled Test Verification

Controlled diagnostic tests against real Oct–Nov 2026 records exposed and resolved 6 Knowledge Layer issues:
1. **Constitution Amendment Priority Fix (`knowledge/bill_type_rules.csv`):** Reordered `Constitution` above `Amendment` so *The Constitution (132nd Amendment) Bill, 2026* classifies as `CONSTITUTION_AMENDMENT_BILL` (not plain `Amendment Bill`), and added `Ordinance`, `Rules`, `Regulations`, `Gazette`, `Appropriation`, and `Finance`.
2. **Greek Homoglyph Normalization (`knowledge/state_taxonomy.py`):** Added `normalize_homoglyphs()` fixing Greek letters such as `ΤΑΧΑΤΙΟΝ` on Kerala's portal into ASCII `TAXATION`.
3. **Expanded Domain Taxonomy (`knowledge/state_taxonomy.py`):** Added coverage for `shops and commercial establishments`, `saral`, `praja viswasam`, `maritime board`, `apartment`, `core urban`, `panchayat raj`, `sakaala`, `senior citizens`, `universities`, `fiscal responsibility`, `toddy workers`, `advocates protection`, `anti-ragging`, and `sportspersons`.
4. **Regional Language Support (`services/monitoring/knowledge_classifier.py`):** Recognizes Kannada (`kn`), Malayalam (`ml`), Telugu (`te`), and Hindi (`hi`) Unicode ranges without false rejection.
5. **Cross-State Collision Prevention (`services/monitoring/bill_identity.py`):** Included `state` in `_norm_title_year_index` so identical titles (e.g. *Appropriation (No. 4) Bill, 2026*) across Kerala and Telangana never collide.
6. **Strict Unknown-Jurisdiction Rejection (`bill_identity.py` & `knowledge_classifier.py`):** Missing/unknown jurisdiction is NEVER defaulted to `"central"`; it is marked `IDENTITY_UNCERTAIN` / `UNKNOWN_JURISDICTION` and quarantined.

---

## 10. Actual Ingestion, Synchronization & 5-Tier Operational Source Health

We replaced binary fake-green indicators with an evidence-based 5-tier operational status model (`LIVE`, `DELAYED`, `DEGRADED`, `OFFLINE`, `UNVERIFIED`) persisted in `storage/monitoring/source_registry_state.json`:
- **LIVE (3 active portals):** `central_prs` (36h window), `state_kerala` (72h window), `state_telangana` (72h window) — verified TLS + live sync completed `2026-11-30T12:06Z`.
- **DEGRADED (4 active portals):** `central_lok_sabha` & `central_rajya_sabha` (client-rendered Next.js SPAs + unverified TLS chain), `state_andhra_pradesh` & `state_karnataka` (synced live via fallback TLS due to unverified NIC/State certificate chain).
- **UNVERIFIED (5 configured planned sources + 19 unconfigured states):** Never marked `LIVE`.
- **Idempotency Proof [Verified Fact]:** Running consecutive full live syncs (`live_sync_verified_1` followed immediately by `live_sync_verified_idempotency_2`) produced:
  - `SYNC1`: 113 live records created + 4 quarantined
  - `SYNC2`: `same_ids=True`, `disc_unchanged=True`, `upd_unchanged=True`, `diff_upd=[]` (0 duplicate bills, 0 mutated `discovered_at`, 0 spurious `last_updated_at` bumps!).

---

## 11. Root Causes Identified & Fixes Implemented

All 12 verified root causes were systematically repaired:
1. Hardcoded frontend mock array → Replaced with 100% live FastAPI `/api/v1/monitoring/latest-bills`, `/source-health`, `/quarantine`, and `/sync-live`.
2. Silent `0.3ms` no-op monitors → Wired `enable_live_fetch=True` live HTTP fetchers with explicit `live_check_performed` tracking so self-checks never fake `LIVE`.
3. Scheduler disabled & unstarted → Enabled `enable_live_fetch=True` in `infrastructure/jobs/runner.py` and surfaced real `scheduler_active` / `next_scheduled_check` honestly (never fabricated when disabled).
4. Dead URLs in `config/monitoring_sources.json` → Updated all 4 dead/legacy endpoints and expanded `KNOWN_LEGISLATIVE_DOMAINS` in `source_url_validator.py`.
5. Telangana HTTP 200 soft-404 trap → Implemented session cookie-jar + `Referer` handshake in `live_fetchers.py` and hard soft-404 detection in `TelanganaSourceAdapter`.
6. Karnataka hardcoded 2024 session → Implemented numeric descending latest-session discovery in `KarnatakaSourceAdapter.extract_latest_session_urls()`.
7. Government TLS chain failures → Verified-TLS-first with explicit `tls_degraded=True` reporting (`DEGRADED` status).
8. PRS detail parser & Unicode slug bugs → Fixed Drupal field extraction (`Introduced`, `Passed`, `Assent`, `House`) and safe URL percent-encoding.
9. Metadata dropped by `ChangeDetector.detect_new_bill()` → Preserved structured dict payload; added canonical status & bill-number comparison and protected verified fields from `None` overwrites.
10. Knowledge Layer & Identity defects → Fixed CSV rule ordering, homoglyphs, taxonomy, regional scripts, cross-state index key, and unknown-jurisdiction quarantine.
11. Pytest contaminating production storage + UUID sorting + timestamp bumps → Isolated test storage paths, added timestamp/date sorting and server-side filtering, and enforced substantive-only `last_updated_at`.
12. `FreshnessService.get_all_sources()` crash & fabricated Central date fallback → Added `get_all_sources()` alias and removed hardcoded `"2026-09-20T07:08:36Z"` fallback.

---

## 12. Source Coverage Limitations & Honest National Scope Boundary

We explicitly disclose what Seance **does not yet cover**:
- **24 of 28 Indian States have zero active connectors (`UNVERIFIED`):** Arunachal Pradesh, Assam, Bihar, Chhattisgarh, Goa, Gujarat, Haryana, Himachal Pradesh, Jharkhand, Madhya Pradesh, Maharashtra, Manipur, Meghalaya, Mizoram, Nagaland, Odisha, Punjab, Rajasthan, Sikkim, Tamil Nadu, Tripura, Uttar Pradesh, Uttarakhand, and West Bengal.
- **State eGazette Ordinances & Commencement Notifications:** Separate State Government Gazette feeds are not yet connected (accounting for the Oct 1 AP Ordinance No. 9/2026 and Oct 31 Telangana Superannuation Ordinance).
- **Sansad Direct SPA Listings:** `sansad.in/ls/legislation/bills` and `sansad.in/rs/legislation/bills` render bill tables client-side via JavaScript; Central bill discovery currently relies on verified PRS BillTrack (`LIVE`) while marking Lok Sabha / Rajya Sabha direct probes `DEGRADED`.
- **Andhra Pradesh Portal Date Omission:** `aplegislature.org` does not publish introduction dates in its bills listing table; Seance displays `"Not published by portal"` rather than fabricating dates.

---

## 13. Frontend Experience Redesign & Before-and-After Visual Verification

The `/latest-bills` page was redesigned from a plain 6-row mock table into Seance's **Legislative Discovery Centre** using the Mercury Dark (`#171721` Onyx, `#1e1e2a` Graphite, `#272735` Obsidian, `#70707d` Slate, `#c3c3cc` Ash, `#ededf3` Ivory, `#5266eb` Cobalt) and Seance Daytime Light semantic design system (`--lb-*` / `.lb-*` in `frontend/app/globals.css`).

### Key Experience Improvements
- **Editorial Header & Real Metrics Strip** (`LatestBillsHeader.tsx`): Real backend totals (`113 Total Discovered · 16 Central · 97 State`, `113 Discovered (7d)`, `0 Recently Updated`, `DEGRADED · 3/7 live portals`).
- **Evidence-Based Source Health Monitor** (`SourceHealthMonitor.tsx`): Replaces fake pulsing green `LIVE` badge with accurate 5-tier status, last verified sync in IST, Review Queue (`4`), manual `Check Sources` trigger, and smooth expandable `Source Health` panel listing active and planned connectors.
- **Segmented Controls, Search & Backend Filters** (`LatestDiscoveryControls.tsx`): Sliding Cobalt jurisdiction control (`All` / `Central` / `State`) with keyboard navigation, `Timeline` / `Table` / `Cards` view switcher, `/` shortcut search bar, Sort (`Latest Legislative Activity`, `Newest Discovered`, `Recently Updated`, `Title A–Z`), and backend-backed `Filters` popover (Event Category, State, Legislative Status, Ministry, Date Range) with removable filter chips.
- **Strict Date Separation & Quick Actions** (`LatestTimelineView.tsx`, `LatestTableView.tsx`, `LatestCardsView.tsx`, `LatestBillDetailDrawer.tsx`): Separates `Introduced` / `Published` / `Gazetted` dates from `Discovered` / `Updated`; offers `View Bill Dossier`, `Understand This Bill` (slide-over plain-language briefing), `Change History`, `Add to Watchlist` (via `WatchlistModal`), and `Official Source ↗`.

### Before & After Visual Evidence (`docs/screenshots/task_1_19_1/`)

| State | Dark Theme (`1440×900`) | Light Theme (`1440×900`) |
|---|---|---|
| **BEFORE (Old Hardcoded Page)** | [`00_before_latest_bills_dark_1440x900.png`](screenshots/task_1_19_1/00_before_latest_bills_dark_1440x900.png) | [`00_before_latest_bills_light_1440x900.png`](screenshots/task_1_19_1/00_before_latest_bills_light_1440x900.png) |
| **AFTER (Redesigned Timeline)** | [`01_after_latest_bills_dark_1440x900.png`](screenshots/task_1_19_1/01_after_latest_bills_dark_1440x900.png) | [`12_after_latest_bills_light_1440x900.png`](screenshots/task_1_19_1/12_after_latest_bills_light_1440x900.png) |
| **AFTER (Table View)** | [`10_table_view_dark_1440x900.png`](screenshots/task_1_19_1/10_table_view_dark_1440x900.png) | [`13_table_view_light_1440x900.png`](screenshots/task_1_19_1/13_table_view_light_1440x900.png) |
| **AFTER (Cards View)** | [`11_cards_view_dark_1440x900.png`](screenshots/task_1_19_1/11_cards_view_dark_1440x900.png) | [`14_cards_view_light_1440x900.png`](screenshots/task_1_19_1/14_cards_view_light_1440x900.png) |

Additional verified Playwright captures:
- Scrolled Timeline: [`02_timeline_scrolled_dark_1440x900.png`](screenshots/task_1_19_1/02_timeline_scrolled_dark_1440x900.png)
- Expanded Source Health Panel: [`03_source_health_expanded_dark_1440x900.png`](screenshots/task_1_19_1/03_source_health_expanded_dark_1440x900.png)
- Quarantine Review Queue Modal: [`04_quarantine_review_queue_dark_1440x900.png`](screenshots/task_1_19_1/04_quarantine_review_queue_dark_1440x900.png)
- Search Results (`"Constitution"`): [`05_search_results_dark_1440x900.png`](screenshots/task_1_19_1/05_search_results_dark_1440x900.png)
- Central Jurisdiction Filter: [`06_central_jurisdiction_dark_1440x900.png`](screenshots/task_1_19_1/06_central_jurisdiction_dark_1440x900.png)
- Filters Popover Open: [`07_filters_popover_dark_1440x900.png`](screenshots/task_1_19_1/07_filters_popover_dark_1440x900.png)
- Slide-Over Detail Drawer (Understand & Dates/Provenance): [`08_bill_detail_drawer_understand_dark_1440x900.png`](screenshots/task_1_19_1/08_bill_detail_drawer_understand_dark_1440x900.png), [`09_bill_detail_drawer_provenance_dark_1440x900.png`](screenshots/task_1_19_1/09_bill_detail_drawer_provenance_dark_1440x900.png)
- Multi-Viewport Responsive & Reduced Motion (`0px` horizontal overflow on all):
  - `1920×1080`: [`15_desktop_1920x1080_dark.png`](screenshots/task_1_19_1/15_desktop_1920x1080_dark.png) (`1920/1920` PASS)
  - `1280×800`: [`16_laptop_1280x800_dark.png`](screenshots/task_1_19_1/16_laptop_1280x800_dark.png) (`1280/1280` PASS)
  - `768×1024`: [`17_tablet_768x1024_dark.png`](screenshots/task_1_19_1/17_tablet_768x1024_dark.png) (`768/768` PASS)
  - `375×812`: [`18_mobile_375x812_dark.png`](screenshots/task_1_19_1/18_mobile_375x812_dark.png) (`375/375` PASS)
  - `prefers-reduced-motion: reduce`: [`19_reduced_motion_dark_1440x900.png`](screenshots/task_1_19_1/19_reduced_motion_dark_1440x900.png) (`animationName: none`, `opacity: 1` PASS)

---

## 14. Automated Test Results & Production Baseline Verification

| Verification Gate | Command / Suite | Result |
|---|---|---|
| **Task 1.19.1 Backend Data Integrity Suite** | `pytest tests/test_task_1_19_1_latest_bills_integrity.py` | **12/12 PASSED** (`6.26s`) |
| **Existing Backend Monitoring, Failure Injection, Live Intel, Freshness & Firewall Suites** | `pytest tests/test_legislative_monitoring.py tests/test_monitoring_api.py tests/test_monitoring_failure_injection.py tests/test_task_8_26_live_intelligence.py tests/test_freshness_service.py tests/test_analytical_firewall_regression.py` | **126/126 PASSED** (0 failures) |
| **Task 1.19.1 Frontend Redesign Vitest Suite** | `npx vitest run __tests__/pages/task-1-19-1-latest-bills-redesign.test.tsx` | **11/11 PASSED** |
| **Full Frontend Vitest Regression Suite** | `cd frontend && npm test` | **59/59 test files · 554/554 tests PASSED** (0 failures) |
| **Frontend TypeScript Typecheck** | `npm run typecheck` (`tsc --noEmit`) | **PASS (0 errors)** |
| **Frontend ESLint (New/Modified Files)** | `npx eslint app/latest-bills components/bills/latest __tests__/pages/task-1-19-1-latest-bills-redesign.test.tsx` | **PASS (0 errors, 0 warnings)** |
| **Next.js Production Build** | `cd frontend && npm run build` | **PASS (31/31 routes compiled cleanly)** |
| **Playwright Live-Browser Verification** | `node scripts/browser_validation_task_1_19_1.js` | **PASS (0 console errors, 0 page errors, 0px overflow across all 5 viewports, 19 screenshots + `.webm` video)** |
| **Frozen Baseline SHA-256 Lock** | `docs/production_baseline.json` | **EXACT MATCH:** `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` |
| **State Stock Prediction Firewall** | `storage/live_knowledge/` + `PredictionRepository` | **PASS (State predictions strictly 0; all 113 live records `KNOWLEDGE_ONLY`)** |

---

## 15. Remaining Risks, Unresolved Issues & Recommended Next Steps

1. **Background Scheduler Activation in Production:** `LEGISLATIVE_MONITOR_ENABLED` remains `false` by default in local development so manual/CI environments do not make unexpected outbound network calls; production deployment should enable `LEGISLATIVE_MONITOR_ENABLED=true` or invoke `scripts/run_live_discovery_sync.py` via cron/GitHub Actions.
2. **Government CA Bundle / TLS Trust:** Importing India's NIC/eMudhra root CA chain into the runtime CA bundle will allow `aplegislature.org`, `kla.kar.nic.in`, and `sansad.in` to verify strictly without `DEGRADED` TLS fallback.
3. **Unrelated `/live-discovery` Mock Cleanup:** `frontend/app/live-discovery/page.tsx` still displays the old 6-bill hardcoded array and should be wired to `/api/v1/monitoring/latest-bills` in a dedicated follow-up task.
4. **National Expansion & eGazette Connectors:** Adding dedicated connectors for the remaining 24 Indian States and official Central/State eGazette Ordinance feeds will close the remaining national coverage gaps.
5. **Task Gate:** Work on **Task 1.19.1 is complete**. Per task instructions, **Task 1.20 has NOT been started** and awaits your review and approval.
