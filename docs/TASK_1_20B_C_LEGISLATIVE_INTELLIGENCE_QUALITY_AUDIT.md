# TASK 1.20B-C — Legislative Intelligence Quality & User Experience Audit

**Project:** Seance — Indian Legislative Intelligence Platform  
**Milestone:** Task 1.20B-C (`LEGISLATIVE INTELLIGENCE QUALITY & USER EXPERIENCE AUDIT`)  
**Audit Date:** `2026-12-03`  
**Scope:** End-to-end legislative intelligence quality, four-stakeholder comprehension, analytical firewall, anticipation/uncertainty framing, and live browser usability audit of the redesigned **Latest Legislative Developments** experience (`/latest-bills` and linked dossiers), followed by narrowly scoped corrections for clear, evidenced defects only.  
**Playwright Audit Harness:** [`scripts/browser_audit_task_1_20b_c.js`](../scripts/browser_audit_task_1_20b_c.js)  
**Machine-Readable Evidence:** [`docs/screenshots/task_1_20b_c/before/audit_report.json`](screenshots/task_1_20b_c/before/audit_report.json) · [`docs/screenshots/task_1_20b_c/after/audit_report.json`](screenshots/task_1_20b_c/after/audit_report.json)

---

## Executive Summary

We audited all **113 real live legislative developments** served by `/api/v1/monitoring/latest-bills`, inspected underlying JSON records in `storage/live_knowledge/records/`, evaluated live `GET /api/v1/bills/{billId}/dossier` payloads across representative Central and State bills, and executed live Playwright browser walkthroughs across all four stakeholder personas (**Investor**, **Business Owner**, **Analyst / Researcher**, and **General Public**) on both Desktop (`1440×900`) and Mobile (`375×812`).

The **before-corrections audit surfaced 9 concrete, evidenced defects** affecting stakeholder comprehension and legislative accuracy—including a pending Central Constitutional Amendment Bill being described as `"Enacted rules"` in backend citizen metadata, raw `"Other / Unclassified"` tokens leaking into prose across 38 bills, raw `"vidhan_sabha"` rendered verbatim across 97 State bills, a silent frontend field-name typo hiding `"Economic & societal context"`, noisy internal pipeline diffs (`Update Detected (NEW_BILL)`, case-only `passed -> Passed`) polluting official legislative timelines, missing instrument distinction (`Bill` vs `Amendment Bill` vs `Constitutional Amendment` vs `Ordinance` vs `Gazette Notified Act`), an Ordinance showing five `"Pending"` Bill stages, unsupported generic business compliance boilerplate when `0` obligations were extracted, and clipped mobile drawer tabs at `375px`.

Every evidenced defect within scope was resolved via targeted, minimal corrections in `services/bill_dossier_service.py` and `frontend/components/bills/latest/*`, then re-verified live in Chromium (`defectsCount: 9 → 0`) with zero regressions and 100% preservation of the frozen analytical baseline and security controls.

---

## 1. Audit Scope and Methodology

1. **Full Live-Data Corpus Inspection:** Audited all `113` JSON records in `storage/live_knowledge/records/` (`16` Central Parliament, `97` State Assemblies: Andhra Pradesh `22`, Karnataka `25`, Kerala `26`, Telangana `24`) against `GET /api/v1/monitoring/latest-bills` and `GET /api/v1/bills/{billId}/dossier`. Checked titles, bill numbers, separated dates (`introduction_date`, `publication_date`, `passage_date`, `assent_date`, `gazette_date`, `effective_date`), instrument types (`document_type`), legislative statuses, summaries, policy domains, languages, source URLs, and document PDFs.
2. **Four-Stakeholder Comprehension Walkthrough:** Evaluated whether **Investors**, **Business Owners**, **Analysts / Researchers**, and the **General Public** can accurately answer each required domain question from actual UI output—distinguishing confirmed facts from interpretations, model outputs, and unavailable data.
3. **Analytical Firewall & Epistemic Boundary Verification:** Verified Central quantitative vs. State qualitative isolation, `KNOWLEDGE_ONLY` live isolation, `INTELLIGENCE_ONLY` corporate exclusion, absence of Buy/Sell/Hold or target price advice, non-guarantee disclosures, and separation of official legislative events from pre-legislative media discussion or anticipation.
4. **Live Browser Usability Audit (Before & After):** Executed Playwright against live FastAPI (`127.0.0.1:8000`, `ENV=development AUTH_PROVIDER=development LEGISLATIVE_MONITOR_ENABLED=false`) and Next.js production builds (`localhost:3000`) across Desktop (`1440×900`) and Mobile (`375×812`), capturing 14 screenshots before corrections and 14 screenshots after corrections.

---

## 2. Real-Data Audit & Stakeholder Scenarios Tested

### 2.1 Live Corpus Summary (`113` Records Audited on `2026-12-03`)

| Dimension | Real Verified Distribution Across 113 Live Records |
|---|---|
| **Jurisdiction & States** | Central Parliament: `16` · Kerala: `26` · Karnataka: `25` · Telangana: `24` · Andhra Pradesh: `22` |
| **Instrument Types (`document_type`)** | `AMENDMENT_BILL`: `76` · `BILL`: `35` · `CONSTITUTION_AMENDMENT_BILL`: `1` · `ORDINANCE`: `1` (plus `23` Telangana records `GAZETTE_NOTIFIED` with confirmed assent & gazette dates) |
| **Legislative Statuses** | `passed`: `76` · `notified`: `23` · `published`: `9` · `pending`: `3` · `in_committee`: `1` · `ordinance_in_force`: `1` |
| **Languages** | English (`en`): `85` · Kannada (`kn`): `25` (Karnataka) · Malayalam (`ml`): `3` (Kerala) |
| **Metadata Gaps (Honest Upstream Reality)** | Missing summary: `98/113` (all 97 State + 1 Central Ordinance) · Missing bill number: `16/113` (all 16 Central PRS records) · Missing all official dates: `23/113` (22 Andhra Pradesh + 1 Central Ordinance) · Missing PDF/source URLs: `0/113` · Truncated 2,000-char PRS summaries: `10/15` |
| **Analytical Firewall Status** | `113/113` live records strictly `analytical_model_status = "KNOWLEDGE_ONLY"` (`0` live stock predictions) |

### 2.2 Representative Bills & Stakeholder Scenarios Tested Live

| # | Bill / Instrument | Jurisdiction & Instrument Type | Official Status & Dates Verified | Primary Stakeholder Scenarios Audited |
|---|---|---|---|---|
| 1 | **The Taxation and Other Laws (Amendment) Bill, 2026** (`the-taxation-and-other-laws-amendment-bill-2026`) | Central Parliament · **Amendment Bill** | `passed` · Intro `4 Aug 2026`, Passed `10 Aug 2026`, Assent unpublished | **Investor** & **Analyst / Researcher**: sector exposure, quantitative horizon (`T-1` to `T+5`) availability vs live `KNOWLEDGE_ONLY` firewall, anticipation vs official milestones, timeline noise, PDF provenance |
| 2 | **The Constitution (132nd Amendment) Bill, 2026 [Delimitation Bills of November 2026]** (`the-constitution-132nd-amendment-bill-2026-delimitation-bills-of-november-2026`) | Central Parliament · **Constitutional Amendment Bill** | `pending` · Intro `30 Nov 2026` (proposal — not yet law) | **General Public**: *"Has it become law yet?"*, plain-language meaning, joint 3-bill Delimitation overview transparency, verification it is never called `"Enacted rules"` |
| 3 | **The Income-tax (Amendment) Ordinance, 2026** (`the-income-tax-amendment-ordinance-2026`) | Central Parliament · **Executive Ordinance** | `ordinance_in_force` · Dates & summary unpublished on PRS | **Analyst / Researcher** & **General Public**: Ordinance vs Bill distinction, temporary executive force & 6-week parliamentary replacement lifecycle, honest missing-date handling |
| 4 | **The Telangana Praja Viswasam (Amendment of Provisions) Bill, 2026** (`telangana-vs-bill-28-2026`) | State · Telangana · **Enacted Amendment · Gazette Notification** | `notified` (`L. A. BILL. NO.28 OF 2026`) · Intro `11 Sept 2026`, Passed `12 Sept 2026`, Assent `17 Oct 2026`, Gazette `17 Oct 2026` | **Business Owner**: enacted legal force vs proposal, honest `0` extracted obligations disclosure, State zero-prediction firewall, chronological timeline accuracy |
| 5 | **The Kerala Shops and Commercial Establishments (Amendment) Bill, 2026** (`kerala-16kla-bill-38-2026`) | State · Kerala · **Amendment Bill** | `published` (`Bill No. 38 of 2026`) · Published `26 Nov 2026` (proposal — not yet introduced or passed) | **Business Owner**: clearly distinguished as proposal (no compliance obligation in force yet), State qualitative firewall |
| 6 | **ಕರ್ನಾಟಕ ಲೋಕಾಯುಕ್ತ (ತಿದ್ದುಪಡಿ) ವಿಧೇಯಕ, 2026** (`karnataka-vs-bill-01-2026`) | State · Karnataka · **Amendment Bill** (Kannada) | `passed` (`Bill No. 01 of 2026`) · Intro `10 Mar 2026`, Assent unpublished, domain unclassified | **Analyst / Researcher** & **General Public**: regional-language honesty (no invented English translation, zero `"Other / Unclassified"` prose leak), State firewall |
| 7 | **The Banking Laws (Amendment) Bill, 2024** (`the-banking-laws-amendment-bill-2024`) & **Karnataka Baseline Bill** (`karnataka-vs-bill-33-2024`) | Frozen Baseline Cross-Check (Central `MODELLED` vs State `NOT_ELIGIBLE`) | Frozen analytical baseline comparison | **Firewall Verification**: confirmed eligible Central baseline bills retain `prediction_available = true` & `T-1..T+5` horizon context while State baseline bills retain `0` predictions |

---

## 3. Findings Grouped by Severity

### High Severity Findings

| ID | Category | Evidenced Defect Observed (Before Corrections) | Impact on Stakeholders | Status |
|---|---|---|---|---|
| **H-1** | **Factual & Epistemic Integrity** | `services/bill_dossier_service.py` generated `COMMON_CITIZEN.fact = "Enacted rules setting consumer transparency benchmarks..."` for **all** bills—including pending proposals (`132nd Amendment Bill, 2026`) and pre-introduction published bills (`Kerala Bill No. 36/38`). Simultaneously, `PlainLanguage` and `BUSINESS_OWNER` fabricated generic regulatory/filing obligations (*"Direct enterprise adaptation required for statutory filings, supervisory inspections, contract revisions..."*) even when `key_provisions = 0` and `obligations = 0`. | Misled citizens into believing pending bills were already enacted law; misled business owners into assuming non-existent compliance obligations. | **Fixed** |
| **H-2** | **Instrument Classification Gap** | `document_type` (`BILL`, `AMENDMENT_BILL`, `CONSTITUTION_AMENDMENT_BILL`, `ORDINANCE`) and `GAZETTE_NOTIFIED` enactment status were hidden from Timeline, Cards, Table, and Drawer headers (visible only inside role-gated technical provenance). `BillDossierService` hardcoded `identity.bill_type = "Government Bill"` even for **`The Income-tax (Amendment) Ordinance, 2026`**. | Users could not reliably distinguish a Bill, Amendment Bill, Constitutional Amendment, Executive Ordinance, Enacted Act / Gazette Notification, Rule, or Regulation—or tell whether a measure was already in force. | **Fixed** |
| **H-3** | **Timeline Integrity & Pipeline Noise** | `BillDossierService.build_timeline()` mixed internal pipeline artifacts (`Update Detected (NEW_BILL)` ×3, case-only `Field 'status' updated from 'passed' to 'Passed'`, `Field 'source' updated from 'None' to 'central_prs'`) directly into official legislative milestones; omitted confirmed Telangana `passage_date` (`12 Sept 2026`) and `gazette_date` (`17 Oct 2026`), sorting `Official Gazette Notification (Date not published)` *before* `Introduction`; and rendered `The Income-tax (Amendment) Ordinance, 2026` with all 5 regular Bill stages stuck on `"Pending"`. | Analysts and researchers could not distinguish official parliamentary/assembly history from internal ingestion events; Telangana's enacted timeline was chronologically inverted. | **Fixed** |
| **H-4** | **Raw Database Token Leak (`Other / Unclassified`)** | Across `38/113` unclassified records (all 25 Kannada Karnataka bills + 13 others), `BillDossierService` injected `"Other / Unclassified"` verbatim into plain-language prose, stakeholder views, and synthetic `"Other / Unclassified Services"` industries (`before/10_analyst_karnataka_kannada_overview.png`). | Produced nonsensical intelligence text for non-English/unclassified records instead of explicitly disclosing incomplete classification. | **Fixed** |

### Medium Severity Findings

| ID | Category | Evidenced Defect Observed (Before Corrections) | Impact on Stakeholders | Status |
|---|---|---|---|---|
| **M-1** | **Silent UI Field Mismatch** | `LatestBillDetailDrawer.tsx` read `plainLanguage?.why_it_could_matter_economically`, whereas the backend returns `why_could_it_matter_economically` (`services/bill_dossier_service.py:657`), silently dropping the `"Economic & societal context"` block on every bill (`before/02_investor_central_taxation_overview.png`). | Investors and analysts lost the grounded economic context section entirely. | **Fixed** |
| **M-2** | **Stakeholder Comprehension & Anticipation/Horizon Gaps** | Switching personas in `LatestBillsHeader` only updated a one-line muted hint; opening a bill did not foreground a persona-tailored briefing answering each persona's core questions. Specifically, Investors were not explicitly shown prediction horizon definitions (`T-1` to `T+5` for vetted baseline only), listed company exposure counts vs. intelligence-only exclusions, or the explicit distinction between **official legislative events** and **pre-legislative media discussion/anticipation** (nor non-guarantee / no-Buy-Sell-Hold disclosures in the briefing). | Stakeholders had to piece together eligibility, anticipation boundaries, and legal force from scattered sections. | **Fixed** |
| **M-3** | **Raw Formatting & Upstream Text Artifacts** | All `97` State bills rendered raw snake_case `vidhan_sabha` verbatim across cards, table rows, drawer headers, and timeline descriptions (`before/06_business_telangana_gazetted_timeline.png`, `before/10_analyst_karnataka_kannada_overview.png`). The MSME Amendment Bill displayed upstream typo `"Ministry of Medium Small and Medium Enterprises (MSME)"` and synthetic `"Technology & IT Services Services"`. All 3 November 30, 2026 Delimitation bills shared identical PRS joint summary text without disclosure. | Reduced institutional polish and risked confusing users into assuming the 3 Delimitation bills were duplicated records. | **Fixed** |
| **M-4** | **Mobile 375px Drawer Tab Clipping** | On `375×812` mobile viewports, the 3rd drawer tab (`Sources & Provenance`) clipped off the right edge as `"Sour..."` (`before/14_mobile_375_drawer_public.png`). | Mobile users could miss the Sources & Provenance tab entirely. | **Fixed** |

### Low Severity & Upstream Real-Data Audit Observations (Documented — Raw Records Not Altered)

| ID | Category | Evidenced Observation in Underlying Live Records (`storage/live_knowledge/records/`) | Handling Under Task 1.20B-C Stop Conditions |
|---|---|---|---|
| **L-1** | **Upstream State Policy Domain Misclassification** | 4 State bills carry noisy upstream keyword tags (`andhra-pradesh-vs-bill-5-2026` Private Medical Establishments, `andhra-pradesh-vs-bill-24-2026` Educational Institutions, `andhra-pradesh-vs-bill-25-2026` Private Skills Universities, `telangana-vs-bill-4-2026` Private Universities are tagged `State Finance / Taxation`), and the Central MSME Amendment Bill is tagged `Technology Policy / Technology & IT Services`. | Raw stored JSON records were **not** mutated; UI phrasing explicitly frames domain tags as preliminary (*"Tagged policy area / verify exact clause-level impact in the official bill text"*) rather than confirmed legal obligations. |
| **L-2** | **Sparse Upstream Portal Metadata** | `98/113` live records have no upstream summary text (`97` State + `1` Central Ordinance), `22` Andhra Pradesh records omit official introduction/passage dates on the AP portal, `16` Central PRS records omit parliamentary bill numbers, and `28` State bills (`25` Kannada + `3` Malayalam) have regional-script titles only. | Never fabricated or guessed; surfaced honestly with explicit `"Not published by portal"`, regional-language notices, and direct official PDF links. |

---

## 4. Evidence and Before / After Screenshots

All **28 screenshots** (14 Before + 14 After) are archived under [`docs/screenshots/task_1_20b_c/`](screenshots/task_1_20b_c/):

| Scenario Audited | Before Screenshot (Defect Evidence) | After Screenshot (Verified Correction) | Key Verified Change |
|---|---|---|---|
| **Desktop Feed (`1440×900`)** | [`before/01_desktop_feed_overview.png`](screenshots/task_1_20b_c/before/01_desktop_feed_overview.png) | [`after/01_desktop_feed_overview.png`](screenshots/task_1_20b_c/after/01_desktop_feed_overview.png) | Quiet `Bill` / `Amendment Bill` instrument labels, zero `vidhan_sabha`, joint Delimitation overview note |
| **Investor · Central Taxation Overview** | [`before/02_investor_central_taxation_overview.png`](screenshots/task_1_20b_c/before/02_investor_central_taxation_overview.png) | [`after/02_investor_central_taxation_overview.png`](screenshots/task_1_20b_c/after/02_investor_central_taxation_overview.png) | Investor Briefing card with sectors/listed companies, `T-1..T+5` horizon firewall (`0` live predictions), anticipation & no-Buy/Sell/Hold notice; `"Economic & societal context"` restored |
| **Investor · Central Taxation Timeline** | [`before/03_investor_central_taxation_timeline.png`](screenshots/task_1_20b_c/before/03_investor_central_taxation_timeline.png) | [`after/03_investor_central_taxation_timeline.png`](screenshots/task_1_20b_c/after/03_investor_central_taxation_timeline.png) | Pipeline noise removed; `Published: Not listed`; Official Milestones separated from Tracking & Version History; `Official events vs. anticipation` callout |
| **Investor · Central Taxation Provenance** | [`before/04_investor_central_taxation_provenance.png`](screenshots/task_1_20b_c/before/04_investor_central_taxation_provenance.png) | [`after/04_investor_central_taxation_provenance.png`](screenshots/task_1_20b_c/after/04_investor_central_taxation_provenance.png) | Explicit `Instrument Type: Amendment Bill`, Official Source, Delayed verification, PDF + Portal links, separated dates |
| **Business Owner · Telangana Gazetted Overview** | [`before/05_business_telangana_gazetted_overview.png`](screenshots/task_1_20b_c/before/05_business_telangana_gazetted_overview.png) | [`after/05_business_telangana_gazetted_overview.png`](screenshots/task_1_20b_c/after/05_business_telangana_gazetted_overview.png) | `Enacted Amendment · Gazette Notification`, `Legislative Assembly` (zero `vidhan_sabha`), `Legal status: Enacted law`, honest `0` extracted obligations disclosure |
| **Business Owner · Telangana Gazetted Timeline** | [`before/06_business_telangana_gazetted_timeline.png`](screenshots/task_1_20b_c/before/06_business_telangana_gazetted_timeline.png) | [`after/06_business_telangana_gazetted_timeline.png`](screenshots/task_1_20b_c/after/06_business_telangana_gazetted_timeline.png) | Exact chronological order restored: Intro `11 Sept 2026` → Passage `12 Sept 2026` → Assent `17 Oct 2026` → Gazette `17 Oct 2026`; zero pipeline noise |
| **Business Owner · Kerala Published Proposal** | [`before/07_business_kerala_published_overview.png`](screenshots/task_1_20b_c/before/07_business_kerala_published_overview.png) | [`after/07_business_kerala_published_overview.png`](screenshots/task_1_20b_c/after/07_business_kerala_published_overview.png) | Explicitly labeled `Still a proposal · Not yet law`; no unsupported filing obligations |
| **Analyst · Central Ordinance Overview** | [`before/08_analyst_central_ordinance_overview.png`](screenshots/task_1_20b_c/before/08_analyst_central_ordinance_overview.png) | [`after/08_analyst_central_ordinance_overview.png`](screenshots/task_1_20b_c/after/08_analyst_central_ordinance_overview.png) | `Executive Ordinance`, `Temporary law (Ordinance in force)`, Analyst Briefing with Fact/Interpretation/Model epistemic separation |
| **Analyst · Central Ordinance Timeline** | [`before/09_analyst_central_ordinance_timeline.png`](screenshots/task_1_20b_c/before/09_analyst_central_ordinance_timeline.png) | [`after/09_analyst_central_ordinance_timeline.png`](screenshots/task_1_20b_c/after/09_analyst_central_ordinance_timeline.png) | Dedicated `Ordinance Lifecycle` (`Promulgated → In Force (Temp.) Active now → House Review Within 6 wks → Act / Lapse`) replacing 5 pending Bill stages |
| **Analyst · Karnataka Kannada Bill** | [`before/10_analyst_karnataka_kannada_overview.png`](screenshots/task_1_20b_c/before/10_analyst_karnataka_kannada_overview.png) | [`after/10_analyst_karnataka_kannada_overview.png`](screenshots/task_1_20b_c/after/10_analyst_karnataka_kannada_overview.png) | Zero `Other / Unclassified` leaks, zero `vidhan_sabha`, explicit `Official language (Kannada)` disclosure |
| **General Public · Pending 132nd Amendment** | [`before/11_public_central_const_amendment_overview.png`](screenshots/task_1_20b_c/before/11_public_central_const_amendment_overview.png) | [`after/11_public_central_const_amendment_overview.png`](screenshots/task_1_20b_c/after/11_public_central_const_amendment_overview.png) | `Constitutional Amendment Bill`, explicit `HAS THIS BECOME LAW YET? No — still a legislative proposal`, Joint Delimitation package note |
| **Sources & Coverage Disclosure (`1440×900`)** | [`before/12_desktop_sources_disclosure.png`](screenshots/task_1_20b_c/before/12_desktop_sources_disclosure.png) | [`after/12_desktop_sources_disclosure.png`](screenshots/task_1_20b_c/after/12_desktop_sources_disclosure.png) | Plain-language coverage limits preserved; zero admin telemetry across all 4 personas |
| **Mobile Feed (`375×812`)** | [`before/13_mobile_375_feed.png`](screenshots/task_1_20b_c/before/13_mobile_375_feed.png) | [`after/13_mobile_375_feed.png`](screenshots/task_1_20b_c/after/13_mobile_375_feed.png) | Clean 2×2 perspective selector, `0px` horizontal overflow |
| **Mobile Drawer (`375×812`, General Public)** | [`before/14_mobile_375_drawer_public.png`](screenshots/task_1_20b_c/before/14_mobile_375_drawer_public.png) | [`after/14_mobile_375_drawer_public.png`](screenshots/task_1_20b_c/after/14_mobile_375_drawer_public.png) | All 3 tabs (`Overview`, `Timeline`, `Sources`) fit cleanly inside `375px` (`allTabsFitInViewport: true`, `0px` overflow) |

---

## 5. Corrections Made (Narrowly Scoped)

No production data, SQLite tables, frozen baseline files, authentication/RBAC rules, or unrelated pages were modified. All edits were strictly scoped to fixing the evidenced defects above:

| File | Action | Targeted Correction Implemented |
|---|---|---|
| [`services/bill_dossier_service.py`](../services/bill_dossier_service.py) | Modified | Normalized `vidhan_sabha`/`vidhan_parishad` & MSME ministry typo for display; preserved `document_type`, `publication_date`, `gazette_date`, `effective_date`, and `language` in runtime provenance; fixed `identity.bill_type` to distinguish Bills, Amendments, Constitutional Amendments, Ordinances, Gazette-Notified Acts, Rules, and Regulations; eliminated `"Enacted rules"` false claims on pending bills, `"Other / Unclassified"` prose leaks, unsupported compliance boilerplate, and synthetic `"Services Services"` suffixes; fixed chronological `build_timeline` ordering (restoring Telangana passage & gazette dates, adding Ordinance lifecycle milestone, filtering case-only & backfill pipeline noise from official milestones). |
| [`frontend/components/bills/latest/LatestIndicators.tsx`](../frontend/components/bills/latest/LatestIndicators.tsx) | Modified | Added `formatHouseLabel`, `formatMinistryLabel`, `classifyLegislativeInstrument`, `resolveLegalForceState`, `isJointDelimitationSummary`, and quiet `EditorialInstrumentTag`. |
| [`frontend/components/bills/latest/LatestTimelineView.tsx`](../frontend/components/bills/latest/LatestTimelineView.tsx), [`LatestCardsView.tsx`](../frontend/components/bills/latest/LatestCardsView.tsx), [`LatestTableView.tsx`](../frontend/components/bills/latest/LatestTableView.tsx) | Modified | Normalized house/ministry labels across all 3 views; surfaced quiet `EditorialInstrumentTag`; added transparent joint Delimitation overview note and regional-language honesty copy. |
| [`frontend/components/bills/latest/LatestBillDetailDrawer.tsx`](../frontend/components/bills/latest/LatestBillDetailDrawer.tsx) | Modified | Fixed silent `why_could_it_matter_economically` field bug; added header `EditorialInstrumentTag` + `Legal status` strip; fixed `375px` mobile 3-tab clipping; added grounded 4-stakeholder Comprehension Briefing card covering horizons (`T-1..T+5`), listed vs. intelligence-only exposure boundaries, anticipation vs. official events, non-guarantee/no-trading-advice disclosures, legal force, and regional-language honesty; implemented Ordinance-aware lifecycle bar and split Tab 2 cleanly into **Official Legislative Milestones** (with `Official events vs. anticipation` callout) and **Tracking & Version History** (with epistemic separation notice). |
| [`frontend/__tests__/pages/task-1-20b-c-intelligence-quality-audit.test.tsx`](../frontend/__tests__/pages/task-1-20b-c-intelligence-quality-audit.test.tsx) | Created | 4 targeted Vitest specs locking in instrument classification, zero `vidhan_sabha`/`Other / Unclassified` leaks, 4-stakeholder briefings, Ordinance lifecycle, and anticipation/firewall disclosures. |
| [`tests/test_task_1_20b_c_dossier_intelligence_quality.py`](../tests/test_task_1_20b_c_dossier_intelligence_quality.py) | Created | 5 backend pytest specs verifying `BillDossierService` on real live Central & State records (`132nd Amendment`, `Income-tax Ordinance`, `Telangana Praja Viswasam`, `Karnataka Bill No. 01`, `MSME Amendment`). |
| [`scripts/browser_audit_task_1_20b_c.js`](../scripts/browser_audit_task_1_20b_c.js) | Created | Reproducible Playwright stakeholder & usability audit harness (`--phase=before` / `--phase=after`). |

---

## 6. Remaining Limitations

1. **Clause-Level Extraction Pending on Live Discovery Corpus (`0/113` extracted clauses):** Newly tracked live bills currently carry official metadata, links to official PDFs, and (for 15/16 Central bills) PRS summaries, but have not undergone full clause-by-clause obligation extraction or corporate exposure mapping. Both the UI and dossier API now state this explicitly rather than fabricating generic compliance boilerplate.
2. **Non-English Regional Legislation (`25` Kannada + `3` Malayalam bills):** Authentic regional-script titles and PDFs are preserved without invented translations; automated English domain classification and plain-language translation await a future verified translation pipeline.
3. **Upstream Domain Tagging Noise (`5` records noted in L-1):** Stored live JSON records were intentionally left unaltered per milestone stop conditions; improving keyword classification rules for future ingestion runs (e.g., Health / Higher Education / MSME taxonomy rules) is recommended in a dedicated ingestion milestone.
4. **National Geographic Coverage (`4` of `28` States Active):** Active connectors cover Central Parliament plus AP, KA, KL, and TS; 5 planned States and 19 unconfigured States remain honestly disclosed as unmonitored.
5. **Cross-Navigation Dossier Route (`/bills/[billId]`):** Full bill dossier navigation works end-to-end (`The Delimitation (Second) Bill, 2026` rendered cleanly), while pre-existing `BillDetailContent.tsx` still probes `/predictions`, `/companies`, and `/anticipation` in parallel (logging 3 benign 404s for `KNOWLEDGE_ONLY` live bills; untouched as an unrelated page outside scope).

---

## 7. Test Results

| Verification Suite | Command / Harness | Result |
|---|---|---|
| **Live Playwright Audit (After Fixes)** | `node scripts/browser_audit_task_1_20b_c.js --phase=after` | **PASS — `0` defects observed** (down from `9`), `0` console errors, `0` page errors, `0px` horizontal overflow (`1440×900` & `375×812`), `3/3` mobile drawer tabs visible, persona auth-invariance `true`, State firewall `true`, full dossier navigation verified (`/bills/the-delimitation-second-bill-2026`). |
| **Targeted Frontend Vitest (Latest Bills + 1.20B-B + 1.20B-C)** | `npx vitest run __tests__/pages/task-1-19-1-latest-bills-redesign.test.tsx __tests__/pages/task-1-20b-b-latest-legislative-developments.test.tsx __tests__/pages/task-1-20b-c-intelligence-quality-audit.test.tsx` | **PASS — 3/3 files, 20/20 tests passed** |
| **Full Frontend Vitest Regression Suite** | `cd frontend; npm test` | **PASS — 61/61 test files, 563/563 tests passed** (`0` failures across all routes, firewalls, onboarding, workspace, watchlists, and monitoring) |
| **Frontend TypeScript & ESLint** | `npm run typecheck` & `npx eslint components/bills/latest __tests__/pages/task-1-20b-c-intelligence-quality-audit.test.tsx` | **PASS — 0 TypeScript errors, 0 ESLint errors, 0 warnings** |
| **Next.js Production Build** | `cd frontend; npm run build` | **PASS — 31/31 routes compiled cleanly** |
| **Backend Dossier, Quality, Integrity, Firewall & Security Suites** | `pytest tests/test_task_8_27_dossier.py tests/test_task_1_20b_c_dossier_intelligence_quality.py tests/test_task_1_19_1_latest_bills_integrity.py tests/test_analytical_firewall_regression.py tests/test_task_1_20b_a5_security_closure.py -q` | **PASS — 47/47 passed** (`20` dossier + `5` 1.20B-C quality + `12` 1.19.1 integrity + `4` analytical firewall + `6` A5 security closure) |

---

## 8. Confirmation of Baseline and Analytical Firewall Integrity

Verified after all corrections and test executions:

| Integrity Invariant | Expected Value | Verified Post-Audit Value | Status |
|---|---|---|---|
| **`docs/production_baseline.json` SHA-256** | `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` | `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` | **EXACT MATCH** |
| **`data/local_dev.sqlite` SHA-256** | `bc8f60074b64ca536db7b3db35b1f4d1c87c79bd2ad50edd6bc2dbbec9b08b5f` | `bc8f60074b64ca536db7b3db35b1f4d1c87c79bd2ad50edd6bc2dbbec9b08b5f` | **EXACT MATCH** |
| **Central Quantitative Predictions** | `4,700` (20 vetted Central baseline bills) | `4,700` | **EXACT MATCH** |
| **State Stock Predictions** | `0` (`data/state_predictions` absent) | `0` (`data/state_predictions` exists: `False`) | **EXACT MATCH** |
| **`INTELLIGENCE_ONLY` Company Stock Predictions** | `0` | `0` | **EXACT MATCH** |
| **Live Discovery Records (`storage/live_knowledge/records/`)** | `113/113` `KNOWLEDGE_ONLY` | `113/113` `KNOWLEDGE_ONLY` | **EXACT MATCH** |
| **No Trading Advice / No Guaranteed Outcomes** | Zero Buy/Sell/Hold ratings, target prices, or certainty claims | Verified across all 4 stakeholder views, drawer, and full dossier | **CONFIRMED** |
| **Persona Authorization & Eligibility Invariance** | Switching personas never elevates RBAC role or model eligibility | Verified in unit tests & live Playwright across all 4 personas | **CONFIRMED** |
| **Production Synchronization / Security Controls** | Zero sync executed; zero auth/RBAC files modified | `source_registry_state.json` untouched; zero security files edited | **CONFIRMED** |
