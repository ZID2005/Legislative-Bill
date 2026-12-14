# TASK 1.20B-A-V — Independent Security & Data-Integrity Verification Report

**Task:** TASK 1.20B-A-V — Independent Security & Data-Integrity Verification  
**Subject Under Review:** Task 1.20B-A implementation and evidence report ([`docs/TASK_1_20B_A_SECURITY_AND_IDENTITY_REMEDIATION.md`](TASK_1_20B_A_SECURITY_AND_IDENTITY_REMEDIATION.md))  
**Verification Date:** 2026-12-01  
**Baseline & Storage Safeguard Status:** **INTACT** — Zero production synchronization executed; frozen baseline SHA-256 and all production storage hashes unchanged byte-for-byte.

---

## Executive Summary & Overall Verdict

**Overall Verdict:** **PARTIAL PASS — BLOCKED FOR PRODUCTION SYNC PENDING CRITICAL API AUTHENTICATION REMEDIATION**

Independent inspection, live strict-TLS handshakes, isolated multi-run synchronization checks, adversarial API authentication testing, and read-only baseline audits confirm that Task 1.20B-A successfully remediated **C-1 (Strict TLS)**, **C-2 (Telangana same-title deduplication)**, **C-3 (Telangana ingestion reconciliation & baseline-diff idempotency)**, and **C-4 (truthful SPA/stage sync telemetry)**, and confirmed that `tests/test_monitoring_api.py::test_monitoring_changes_feed` is genuinely pre-existing.

However, **independent adversarial testing uncovered two CRITICAL authentication/authorization bypasses (`SEC-V1`, `SEC-V2`) and one HIGH silent audit-logging failure (`SEC-V3`) on `POST /api/v1/monitoring/sync-live`**, plus **two MEDIUM downstream Telangana alias/display gaps (`ID-1`, `ID-2`)**. Because unauthenticated or arbitrary callers can forge non-platform JWTs or plaintext colon-delimited bearer tokens to trigger live external scraping (`HTTP 200 OK`) in both development and production auth providers, **Task 1.20B-A cannot yet be signed off for production synchronization or progression to Task 1.20B-B**.

| Verification Area | Verdict | Key Findings |
|---|---|---|
| **1. Strict TLS Verification** | **PASS** *(3 defense-in-depth notes)* | Zero insecure TLS fallbacks (`verify=False`, `CERT_NONE`, `_create_unverified_context`) across production code. `build_strict_tls_context()` enforces `CERT_REQUIRED`, `check_hostname=True`, `TLSv1_2+`, `VERIFY_X509_PARTIAL_CHAIN=False`. Live full-chain TLS handshakes pass on all 6 portals + Telangana preview host; hostname mismatch (`verify_code=62`) and missing-intermediate (`verify_code=20`) fail closed. |
| **2. Telangana Identity Verification** | **CORE INGESTION PASS / PARTIAL DOWNSTREAM ALIAS GAPS** | Live `billsActs` (28 rows) confirms exact official numbers, Act numbers, and dates. Both same-title bills (`L.A. Bill No. 1` / `Act No. 3` and `L.A. Bill No. 26` / `Act No. 25`) are retained separately; genuine `Bill No. 2` (`Act No. 1`, GHMC) gets `telangana-la-bill-2-2026`; Bills 16 & 20 reconcile without hijacking or duplication. **Gaps:** direct exposure queries for `telangana-vs-bill-16-2026` return `0` vs `5` for `telangana-vs-bill-2-2026` (`ID-1`), and Discovery/Dossier primary `bill_number` still shows baseline misnumbered strings (`ID-2`). |
| **3. Synchronization Verification** | **PASS** *(pre-existing `CentralMonitor` quarantine note)* | Isolated 2-run live Telangana rehearsal (`113 -> 115` records; Run 2: `0` new, `0` changed, `0` doc, `0` new events, `0` new versions on `ts-1`/`ts-2`) and 3-run AP collision test (`0` events/`0` versions across all 3 runs) passed. Live Sansad LS/RS probes return HTTP 200 with `content_extracted=False`, `sync_completed=False`, `last_live_success_at=None`, `DEGRADED`. `VERIFIED_EMPTY` cleanly distinguishes verified empty checks (`LIVE`) from extraction failures (`DEGRADED`). |
| **4. API Security Verification** | **FAIL (BLOCKER)** | Missing auth, raw `X-Tenant-ID`/`X-User-ID` headers, tampered `iss="legis_saas_auth_engine"` JWTs, expired/revoked tokens, `MEMBER`/`VIEWER` roles, and cross-tenant spoofing are properly blocked (`401`/`403`). **CRITICAL BYPASSES:** (1) any unsigned/forged 3-part JWT without `iss="legis_saas_auth_engine"` triggers sync (`200 OK`) in both DEV and PROD modes (`SEC-V1`); (2) plaintext `Bearer attacker:org_a:ADMIN` triggers sync (`200 OK`) in both modes (`SEC-V2`); (3) audit log write silently fails via `ModuleNotFoundError: schemas.saas` (`SEC-V3`). |
| **5. Test Failure Investigation** | **CONFIRMED PRE-EXISTING** | `tests/test_monitoring_api.py::test_monitoring_changes_feed` fails (`AssertionError: assert 'severity' in ...`) due to pre-existing omission of `severity` in `ChangeEventDetailResponse` (`api/schemas.py`, identical in git `HEAD`), surfaced once `storage/monitoring/change_events/` became non-empty. Unaffected by Task 1.20B-A. |
| **6. Integrity Safeguards** | **PASS (100% INTACT)** | Frozen baseline SHA-256 matches `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7`; all production storage hashes unchanged; `4,700` Central predictions and `0` State stock predictions intact; `113/113` live records remain `KNOWLEDGE_ONLY`. |

---

## 1. Strict TLS Verification

### 1.1 Static Codebase Scan & Fetch-Path Inspection
A full codebase scan across all `.py` files (excluding `.venv`, `venv`, `node_modules`, `.git`, `__pycache__`) confirmed **zero** active occurrences of insecure TLS patterns in production or script paths:

- `_create_unverified_context`: `1` hit (negative test assertion at [`tests/test_task_1_20b_a_security_and_identity.py:201`](../tests/test_task_1_20b_a_security_and_identity.py#L201))
- `verify=False`: `1` hit (negative test assertion at [`tests/test_task_1_20b_a_security_and_identity.py:202`](../tests/test_task_1_20b_a_security_and_identity.py#L202))
- `verify = False`: `0` hits
- `CERT_NONE`: `2` hits (negative test assertion at line `203` and intentional bad-context injection test at line `291` in [`tests/test_task_1_20b_a_security_and_identity.py`](../tests/test_task_1_20b_a_security_and_identity.py#L203))
- `check_hostname = False`: `1` hit (intentional bad-context injection test at line `290` in [`tests/test_task_1_20b_a_security_and_identity.py`](../tests/test_task_1_20b_a_security_and_identity.py#L290))
- `check_hostname=False`: `0` hits
- `allow_tls_fallback`: `0` hits

Module-by-module inspection of all HTTP/TLS fetch paths:
- [`services/monitoring/tls_policy.py`](../services/monitoring/tls_policy.py#L155-L199): `build_strict_tls_context()` creates `ssl.create_default_context()`, enforces `verify_mode = ssl.CERT_REQUIRED`, `check_hostname = True`, `minimum_version = ssl.TLSVersion.TLSv1_2`, explicitly clears `ssl.VERIFY_X509_PARTIAL_CHAIN`, and loads OS default roots, `certifi.where()`, and [`config/certs/verified_intermediates.pem`](../config/certs/verified_intermediates.pem).
- [`services/monitoring/live_fetchers.py`](../services/monitoring/live_fetchers.py#L113-L246): `_http_get()` constructs `build_strict_tls_context()`, rejects any caller-supplied context where `ctx.verify_mode != ssl.CERT_REQUIRED or not ctx.check_hostname` (lines `145–159`) with `StrictTLSVerificationError`, never retries on SSL failure, and maps SSL exceptions via `extract_ssl_verification_details()` + `make_tls_failure_error()`.
- [`services/monitoring/live_fetchers.py`](../services/monitoring/live_fetchers.py#L542-L625): `fetch_state_telangana()` implements the two-step cookie + `Referer` handshake with the exact same `CERT_REQUIRED` + `check_hostname` defense-in-depth guard (lines `562–576`) and fail-closed `StrictTLSVerificationError` handling (lines `595–602`).
- [`ingestion/state/downloader.py`](../ingestion/state/downloader.py#L130-L141): `StateDocumentDownloader.download_document()` initializes `strict_tls_ctx = build_strict_tls_context()` and passes `verify=strict_tls_ctx` to `httpx.AsyncClient`; retries up to `max_retries` on transient errors, always with `strict_tls_ctx` (no unverified fallback).
- [`scripts/test_live_source_connectivity.py`](../scripts/test_live_source_connectivity.py#L84-L147): uses `build_strict_tls_context()` and fails closed (`status = "UNVERIFIED"`, `tls_verified = False`) on SSL errors.
- Legacy/auxiliary callers (`ingestion/parliament/connector.py:167`, `ingestion/parliament/downloader.py:130`, `ingestion/companies/company_loader.py:968`): contain no unverified TLS fallback (they use default verified `httpx`/`urllib` verification), though they do not route through `build_strict_tls_context()`.

### 1.2 Runtime Context & Intermediate Certificate Provenance
Runtime inspection of `build_strict_tls_context()` confirmed:
```
CTX: {'verify_mode': 'CERT_REQUIRED', 'check_hostname': True, 'minimum_version': 'TLSv1_2', 'partial_chain_flag_set': False}
```

Verification of all 3 certificates in [`config/certs/verified_intermediates.pem`](../config/certs/verified_intermediates.pem) against [`config/certs/MANIFEST.json`](../config/certs/MANIFEST.json) via `ssl.PEM_cert_to_DER_cert` + `ssl._ssl._test_decode_cert`:

| # | Manifest Label | DER SHA-256 Match | Self-Signed (`subject == issuer`) | Valid From (`notBefore`) | Valid Until (`notAfter`) | `caIssuers` (Decoded AIA) |
|---|---|---|---|---|---|---|
| 0 | `RapidSSL TLS RSA CA G1 (DigiCert Inc)` | `True` (`4422e963ee53cd58cc9f85cd40bf5ffec0095fdf1a154535661c1c06bcadc69b`) | `False` | `Nov  2 12:24:33 2017 GMT` | `Nov  2 12:24:33 2027 GMT` | `None` |
| 1 | `Let's Encrypt YR1 (ISRG)` | `True` (`13949634d99cd6fd6aa80bc034fefacceb1969feef986586713ecdbb05758d3f`) | `False` | `Sep  3 00:00:00 2025 GMT` | `Sep  2 23:59:59 2028 GMT` | `('http://yr.i.lencr.org/',)` |
| 2 | `ISRG Root YR (Cross-Signed Intermediate by ISRG Root X1)` | `True` (`072639d0b140d5bffae16ad9c3f6cc6086040621f51ee61a6d46a8915c07cf76`) | `False` | `May 13 00:00:00 2026 GMT` | `Sep  2 23:59:59 2032 GMT` | `('http://x1.i.lencr.org/',)` |

### 1.3 Live Strict-TLS Full-Chain Verification Results (Observed 2026-12-01)
Direct socket + `build_strict_tls_context().wrap_socket()` handshakes (read-only TLS handshakes, zero storage writes) succeeded across all 6 configured legislative hosts plus Telangana's PDF preview subdomain:

| Host | Outcome | Protocol & Cipher | Leaf CN & SANs | Verified Full Chain (`ssock.get_verified_chain()`) | Leaf `notAfter` |
|---|---|---|---|---|---|
| `sansad.in` | **PASS** | `TLSv1.3` / `TLS_AES_256_GCM_SHA384` | `*.sansad.in` (`*.sansad.in`, `www.parliament.in`, `www.digitalsansad.in`, `www.parliamentofindia.in`) | `['*.sansad.in', 'GlobalSign GCC R46 OV TLS CA 2025', 'GlobalSign Root R46']` | `Jun  4 09:56:51 2027 GMT` |
| `prsindia.org` | **PASS** | `TLSv1.3` / `TLS_AES_256_GCM_SHA384` | `*.prsindia.org` (`*.prsindia.org`, `prsindia.org`) | `['*.prsindia.org', 'RapidSSL TLS RSA CA G1', 'DigiCert Global Root G2']` | `Feb 14 23:59:59 2027 GMT` |
| `aplegislature.org` | **PASS** | `TLSv1.3` / `TLS_AES_256_GCM_SHA384` | `*.aplegislature.org` (`*.aplegislature.org`, `aplegislature.org`) | `['*.aplegislature.org', 'RapidSSL TLS RSA CA G1', 'DigiCert Global Root G2']` | `Jun  3 23:59:59 2027 GMT` |
| `kla.kar.nic.in` | **PASS** | `TLSv1.2` / `ECDHE-RSA-AES256-GCM-SHA384` | `kla.kar.nic.in` (`kla.kar.nic.in`) | `['kla.kar.nic.in', 'YR1', 'Root YR', 'ISRG Root X1']` | `Feb  2 06:56:04 2027 GMT` |
| `niyamasabha.org` | **PASS** | `TLSv1.3` / `TLS_AES_256_GCM_SHA384` | `niyamasabha.org` (`niyamasabha.org`, `www.niyamasabha.org`) | `['niyamasabha.org', 'YE2', 'Root YE', 'ISRG Root X2']` | `Dec 27 06:25:32 2026 GMT` |
| `legislature.telangana.gov.in` | **PASS** | `TLSv1.3` / `TLS_AES_256_GCM_SHA384` | `*.telangana.gov.in` (`*.telangana.gov.in`, `telangana.gov.in`) | `['*.telangana.gov.in', 'RapidSSL TLS RSA CA G1', 'DigiCert Global Root G2']` | `Apr 21 23:59:59 2027 GMT` |
| `legislation-legislature.telangana.gov.in` | **PASS** | `TLSv1.2` | `*.telangana.gov.in` | *(verified against RapidSSL / DigiCert Global Root G2)* | `Apr 23 23:59:59 2027 GMT` |

*Operational Expiry Note:* `niyamasabha.org` uses a 90-day Let's Encrypt certificate expiring `Dec 27 06:25:32 2026 GMT` (~26 days after `2026-12-01`). Automated monitoring should alert if upstream renewal does not occur.

### 1.4 Failed TLS & `VERIFIED` Promotion-Gate Testing
1. **Live Hostname Mismatch Test:** Connecting with `build_strict_tls_context()` to `prsindia.org:443` while asserting `server_hostname="wrong-hostname.example.gov.in"` failed immediately with:
   `SSLCertVerificationError: verify_code=62 msg=Hostname mismatch, certificate is not valid for 'wrong-hostname.example.gov.in'.`
2. **Live Missing-Intermediate Test:** Calling `build_strict_tls_context(include_verified_intermediates=False)` against `aplegislature.org` and `kla.kar.nic.in` failed both handshakes with:
   `verify_code=20 msg=unable to get local issuer certificate` — proving both servers omit intermediate certs and that `VERIFY_X509_PARTIAL_CHAIN=False` requires full root termination.
3. **Unverified Context Injection Guard & Non-Retryable Failure:** Verified by `TestC1StrictTLSPolicy` (`tests/test_task_1_20b_a_security_and_identity.py::test_tls_failure_cannot_silently_downgrade_or_retry_unverified` and `test_http_get_refuses_unverified_ssl_context_object`): simulated `SSLCertVerificationError` triggers `StrictTLSVerificationError` after **1** `urlopen` call (`non_retryable=True`, `retried_with_unverified_tls=False`, `fallback_attempted=False`), and injected `CERT_NONE` / `check_hostname=False` contexts are refused before any network I/O.
4. **Certificate-Failure Promotion Gate:** Verified in code ([`services/monitoring/update_processor.py:182-195,425-431`](../services/monitoring/update_processor.py#L182-L195) and [`storage/live_knowledge_repository.py:350-356`](../storage/live_knowledge_repository.py#L350-L356)) and via `test_failed_tls_verification_cannot_produce_verified_records`: `tls_verification_failed=True` quarantines under `TLS_VERIFICATION_FAILED` (0 live records); `tls_verified=False` remains `DISCOVERED` with `verified_at=None` and raises `ValueError` if promoted to `LiveStatus.VERIFIED`.

### 1.5 Defense-in-Depth TLS Observations (Non-Blocking)
- **`TLS-1` (`Low`) — `fetch_central_prs` Detail Enrichment Error Handling ([`services/monitoring/live_fetchers.py:308-326`](../services/monitoring/live_fetchers.py#L308-L326)):** If an individual PRS detail URL raises `StrictTLSVerificationError`, the exception is caught and logged as a warning, yet `rec["source_url"]` is still set to `detail_url` while `rec["tls_verified"]` retains `True` from the listing page (unlike `fetch_state_kerala` at lines `482–483`, which re-raises `StrictTLSVerificationError`).
- **`TLS-2` (`Low`) — Default-Permissive `is not False` Check ([`services/monitoring/update_processor.py:426`](../services/monitoring/update_processor.py#L426), [`storage/live_knowledge_repository.py:352`](../storage/live_knowledge_repository.py#L352)):** `tls_ok` checks `new_val.get("tls_verified") is not False` rather than requiring `new_val.get("tls_verified") is True`. While all live fetchers stamp `tls_verified=True` explicitly, injected/custom callers omitting `tls_verified` (`None`) would be treated as `tls_ok=True`.
- **`TLS-3` (`Low`) — Auxiliary Legacy Fetchers:** `ingestion/parliament/connector.py:167`, `ingestion/parliament/downloader.py:130`, and `ingestion/companies/company_loader.py:968` use default library verification rather than `build_strict_tls_context()`.

---

## 2. Telangana Identity Verification

### 2.1 Live Authoritative Source Verification (`legislature.telangana.gov.in/billsActs`)
Executing `fetch_state_telangana(min_year=2026, limit=50)` in-memory (no storage writes) fetched `HTTP 200` with `tls_verified=True` and extracted **28** official 2026 records. The two same-title bills, genuine `Bill No. 1` and `Bill No. 2`, and historical misnumbered baseline bills (`16` and `20`) matched the following authoritative values:

| Official Title | Official Bill No. | Official Act No. | Official Dates (Intro / Pass / Assent / Gazette) | Official Source ID & Preview Token (`PreviewPage.tsl?q=...`) | Canonical Identity & Mapping |
|---|---|---|---|---|---|
| *The Telangana Municipalities (Fourth Amendment) Bill, 2026* | `L.A. BILL NO.1 OF 2026` | `Act No. 3 of 2026` | `2026-01-02` / `2026-01-02` / `2026-01-11` / `2026-01-11` (`notified`) | `ts-preview:462e74850d85b8a9` (`q=ZmlsZVBhdGg9YmFzZVBhdGgmZmlsZU5hbWU9QmlsbHMvUGFzc2VkQmlsbHMvRW5nbGlzaC9FbmdfcGFzc2JpbGxfTEFCSUxMTk9fMV9PRl8yMDI2X0VfMTZfOV9fMTg0X3ZfMS5wZGY=`) | **`telangana-la-bill-1-2026`** (`ALLOC-TS-2026-001`; distinct from Bill 26 and never collides with `telangana-vs-bill-1-2026`) |
| *The Telangana Municipalities (Fourth Amendment) Bill, 2026* | `L. A. BILL. NO.26 OF 2026` | `Act No. 25 of 2026` | `2026-09-10` / `2026-09-11` / `2026-09-28` / `2026-10-01` (`notified`) | `ts-preview:8a2ea091aa948b49` (`q=ZmlsZVBhdGg9YmFzZVBhdGgmZmlsZU5hbWU9QmlsbHMvUGFzc2VkQmlsbHMvRW5nbGlzaC9FbmdfcGFzc2JpbGxfTEFCSUxMTk9fMjZfT0ZfMjAyNl9FXzE2XzExX18yMDlfdl8xLnBkZg==`) | **`telangana-vs-bill-26-2026`** (retained separately via `KEEP_SEPARATE: DISTINCT_OFFICIAL_BILL_NUMBERS`) |
| *The Greater Hyderabad Municipal Corporation (Amendment) Bill, 2026* | `L.A. BILL NO.2 OF 2026` | `Act No. 1 of 2026` | `2026-01-02` / `2026-01-02` / `2026-01-11` / `2026-01-11` (`notified`) | `ts-preview:ab5c2ca160bbc3ae` (`q=ZmlsZVBhdGg9YmFzZVBhdGgmZmlsZU5hbWU9QmlsbHMvUGFzc2VkQmlsbHMvRW5nbGlzaC9FbmdfcGFzc2JpbGxfTEFCSUxMTk9fMl9PRl8yMDI2X0VfMTZfOV9fMTg1X3ZfMS5wZGY=`) | **`telangana-la-bill-2-2026`** (`ALLOC-TS-2026-002`; never hijacks `telangana-vs-bill-2-2026`) |
| *The Telangana Hate Speech and Hate Crimes (Prevention) Bill, 2026* | `L.A. BILL NO.20 OF 2026` | `null` (`introduced`) | `2026-03-29` / `null` / `null` / `null` | `ts-preview:51f10666ca9a025c` (`q=ZmlsZVBhdGg9YmFzZVBhdGgmZmlsZU5hbWU9QmlsbHMvUGFzc2VkQmlsbHMvRW5nbGlzaC9FbmdfcGFzc2JpbGxfTEFCSUxMTk9fMjBfT0ZfMjAyNl9FXzE2XzEwX18yMDNfdl8xLnBkZg==`) | Reconciled via **`REC-TS-2026-001`**: historical alias `telangana-vs-bill-1-2026` ↔ canonical `telangana-vs-bill-20-2026` (disavows `1/2026`) |
| *The Telangana Goods and Services Tax (Second Amendment) Bill, 2026* | `L. A. BILL. NO.16 OF 2026` | `Act No. 17 of 2026` | `2026-03-25` / `2026-03-30` / `2026-04-18` / `2026-04-22` (`notified`) | `ts-preview:36db74481861cb44` (`q=ZmlsZVBhdGg9YmFzZVBhdGgmZmlsZU5hbWU9QmlsbHMvUGFzc2VkQmlsbHMvRW5nbGlzaC9FbmdfcGFzc2JpbGxfTEFCSUxMTk9fMTZfT0ZfMjAyNl9FXzE2XzEwX18xOTlfdl8xLnBkZg==`) | Reconciled via **`REC-TS-2026-002`**: historical alias `telangana-vs-bill-2-2026` ↔ canonical `telangana-vs-bill-16-2026` (disavows `2/2026`) |

During live parsing, `TelanganaSourceAdapter` logged:
`[Telangana Dedup] KEEP_SEPARATE (DISTINCT_OFFICIAL_BILL_NUMBERS): identical title 'The Telangana Municipalities (Fourth Amendment) Bill, 2026' retained separately (existing=L. A. BILL. NO.26 OF 2026 / Act No. 25 of 2026 vs candidate=L.A. BILL NO.1 OF 2026 / Act No. 3 of 2026)`.

### 2.2 Canonical Reconciliation Registry & Disavowal Verification
Inspection of [`config/identity_reconciliation.json`](../config/identity_reconciliation.json) and [`services/monitoring/identity_reconciliation.py`](../services/monitoring/identity_reconciliation.py) alongside frozen baseline files [`data/state_bills/metadata/telangana-vs-bill-1-2026.json`](../data/state_bills/metadata/telangana-vs-bill-1-2026.json) and [`data/state_bills/metadata/telangana-vs-bill-2-2026.json`](../data/state_bills/metadata/telangana-vs-bill-2-2026.json) confirms:
- Frozen baseline `telangana-vs-bill-1-2026` stored `bill_number="L.A. Bill No. 1 of 2026"` and `introduction_date="2026-03-02"`. `REC-TS-2026-001` maps `telangana-vs-bill-1-2026` ↔ `telangana-vs-bill-20-2026`, sets `corrected_bill_number="L.A. BILL NO.20 OF 2026"`, `corrected_introduction_date="2026-03-29"`, and explicitly disavows `(1, 2026)`.
- Frozen baseline `telangana-vs-bill-2-2026` stored `bill_number="L.A. Bill No. 2 of 2026"`, `introduction_date="2026-03-04"`, and `status="passed_both"`. `REC-TS-2026-002` maps `telangana-vs-bill-2-2026` ↔ `telangana-vs-bill-16-2026`, sets `corrected_bill_number="L. A. BILL. NO.16 OF 2026"`, `corrected_act_number="Act No. 17 of 2026"`, `corrected_introduction_date="2026-03-25"`, `corrected_passage_date="2026-03-30"`, `corrected_assent_date="2026-04-18"`, `corrected_gazette_date="2026-04-22"`, `corrected_status="notified"`, and explicitly disavows `(2, 2026)`.
- Genuine `L.A. Bill No. 1 of 2026` (`ALLOC-TS-2026-001`) receives `telangana-la-bill-1-2026` and genuine `L.A. Bill No. 2 of 2026` (`ALLOC-TS-2026-002`) receives `telangana-la-bill-2-2026`.

### 2.3 Dossier, Watchlist, and Corporate Exposure Reference Matrix
Direct non-mutating queries across `UnifiedLegislativeDiscoveryService`, `BillDossierService`, `WatchlistService`, `CompanyIntelligenceService`, `CompanyExposureRepository`, and `StateCorporateExposureRepository` produced:

| Queried ID | Discovery Resolved ID & `bill_number` | Dossier Resolved ID, `bill_number`, Exposures & Recon ID | Watchlist `validate_and_normalize_entity` | Direct Exposure Queries (`CompanyIntel` / `CompanyExpRepo` / `StateCorpExpRepo`) |
|---|---|---|---|---|
| `telangana-vs-bill-1-2026` | `telangana-vs-bill-1-2026` (`L.A. Bill No. 1 of 2026`) | `telangana-vs-bill-1-2026` (`L.A. Bill No. 1 of 2026`), `0` exposures, `REC-TS-2026-001` | `('telangana-vs-bill-1-2026', 'The Telangana Hate Speech and Hate Crimes (Prevention) Bill, 2026')` | `0` / `0` / `0` |
| `telangana-vs-bill-20-2026` | `telangana-vs-bill-1-2026` (`L.A. Bill No. 1 of 2026`) | `telangana-vs-bill-1-2026` (`L.A. Bill No. 1 of 2026`), `0` exposures, `REC-TS-2026-001` | `('telangana-vs-bill-1-2026', 'The Telangana Hate Speech and Hate Crimes (Prevention) Bill, 2026')` | `0` / `0` / `0` |
| `telangana-vs-bill-2-2026` | `telangana-vs-bill-2-2026` (`L.A. Bill No. 2 of 2026`) | `telangana-vs-bill-2-2026` (`L.A. Bill No. 2 of 2026`), **`5`** exposures, `REC-TS-2026-002` | `('telangana-vs-bill-2-2026', 'The Telangana Goods and Services Tax (Second Amendment) Bill, 2026')` | **`5` / `5` / `5`** (`ITC`, `SBIN`, `HDFCBANK`, `ICICIBANK`, `HINDUNILVR`) |
| `telangana-vs-bill-16-2026` | `telangana-vs-bill-2-2026` (`L.A. Bill No. 2 of 2026`) | `telangana-vs-bill-2-2026` (`L.A. Bill No. 2 of 2026`), **`5`** exposures, `REC-TS-2026-002` | `('telangana-vs-bill-2-2026', 'The Telangana Goods and Services Tax (Second Amendment) Bill, 2026')` | **`0` / `0` / `0`** *(Gap `ID-1`)* |
| `telangana-vs-bill-26-2026` | `None` *(live-only record)* | `telangana-vs-bill-26-2026` (`L. A. BILL. NO.26 OF 2026`), `0` exposures, `None` | `ValueError: Bill 'telangana-vs-bill-26-2026' not found in Central or State bill repository` *(Note `ID-3`)* | `0` / `0` / `0` |

### 2.4 Discovered Identity & Reference Gaps
- **`ID-1` (`Medium`) — Direct Corporate Exposure Lookup Fails for Canonical Alias `telangana-vs-bill-16-2026`:** While `BillDossierService.get_dossier("telangana-vs-bill-16-2026")` resolves to `bill.bill_id == "telangana-vs-bill-2-2026"` and returns all `5` corporate exposures from [`data/state_bills/corporate_exposure/telangana-vs-bill-2-2026.json`](../data/state_bills/corporate_exposure/telangana-vs-bill-2-2026.json), calling `CompanyIntelligenceService.get_companies_for_bill("telangana-vs-bill-16-2026")`, `CompanyExposureRepository.get_companies_for_bill("telangana-vs-bill-16-2026")`, or `StateCorporateExposureRepository.get_by_bill("telangana-vs-bill-16-2026")` directly returns **`0` exposures** because [`storage/state_corporate_exposure_repository.py:104-118`](../storage/state_corporate_exposure_repository.py#L104-L118) does not consult `IdentityReconciliationRegistry.resolve_historical_id()`.
- **`ID-2` (`Medium`) — Discovery & Dossier Primary `bill_number` Fields Still Display Misnumbered Baseline Strings:** `UnifiedLegislativeDiscoveryService._build_state_records()` ([`services/unified_legislative_discovery.py:282-384`](../services/unified_legislative_discovery.py#L282-L384)) and `BillDossierService.resolve_bill()` ([`services/bill_dossier_service.py:147-164`](../services/bill_dossier_service.py#L147-L164)) only populate `provenance["reconciled_official_bill_number"]` without applying `IdentityReconciliationRegistry.apply_to_known_record()` in memory. Consequently, `discovery_bill_no` and `DossierIdentity.bill_number` for `telangana-vs-bill-1-2026`/`20` and `telangana-vs-bill-2-2026`/`16` still surface `L.A. Bill No. 1 of 2026` and `L.A. Bill No. 2 of 2026` instead of `L.A. BILL NO.20 OF 2026` and `L. A. BILL. NO.16 OF 2026`.
- **`ID-3` (`Low` / Pre-Existing) — `WatchlistService` Limited to Baseline Repos:** `WatchlistService.validate_and_normalize_entity("BILL", "telangana-vs-bill-26-2026")` raises `ValueError` because [`services/watchlist_service.py:281-301`](../services/watchlist_service.py#L281-L301) only checks `BillRepository` and `StateBillRepository`, not `LiveKnowledgeRepository`.

---

## 3. Synchronization Verification

### 3.1 Isolated Multi-Run Idempotency Results
1. **Live Two-Run Telangana Rehearsal (`scripts/reconcile_telangana_identity.py --live-rehearsal`):** Executed in a temporary directory seeded with a read-only copy of production `storage/live_knowledge/` (`113` records) against live `legislature.telangana.gov.in/billsActs` (`28` 2026 records over strict TLS):
   - **Run 1 (`3addd448-c9fd-408f-a4c3-f8d4b0545662`):** `input_records_count=28`, `live_records: 113 -> 115` (`telangana-la-bill-1-2026` and `telangana-la-bill-2-2026` discovered), `run1_new_bills=2`, `run1_changed_bills=23` (one-time `act_number` and baseline overlay backfill), `run1_document_changes=2`, `events_after_run1=27`, `duplicate_created_for_historical_bill_16=false`, `duplicate_created_for_historical_bill_20=false`, `bill_26_preserved=true`.
   - **Run 2 (`fca5bfcb-48ad-4e68-8938-924675c56b24`, identical input):** `run2_new_bills=0`, `run2_changed_bills=0`, `run2_document_changes=0`, `events_after_run2=27` (`run2_new_events=0`), `run2_new_versions_ts1=0`, `run2_new_versions_ts2=0`, `idempotent_second_run_passed=true`.
2. **Isolated 3-Run Contradictory Baseline Collision Test (`state_andhra_pradesh`):** Injected a contradictory candidate claiming `L.A. Bill No. 1 of 2026` with title *"The Andhra Pradesh Goods and Services Tax (Amendment) Bill, 2026"* against baseline `andhra-pradesh-vs-bill-1-2026` (*The Andhra Pradesh Municipal Laws (Amendment) Bill, 2026*):
   - **Runs 1, 2, 3:** `BillIdentityService` refused the hijack and quarantined the candidate as `IDENTITY_UNCERTAIN` on all 3 runs (`new=0, chg=0, doc=0, events=0, versions=0` across Run 1, Run 2, and Run 3).

### 3.2 Live Sansad SPA Probe & Verified-Empty Distinguishability
Executing live strict-TLS probes (`fetch_central_sansad_probe`) into an isolated temporary `MonitoringSourceRegistry`:
- `central_lok_sabha` (`https://sansad.in/ls/legislation/bills`): `http=200`, `tls_verified=True`, `content_retrieved=True`, `content_extracted=False`, `sync_completed=False`, `last_live_success_at=None`, `last_verified_sync_at=None`, `extraction_status=SPA_EXTRACTION_UNAVAILABLE`, `op_status=DEGRADED`.
- `central_rajya_sabha` (`https://sansad.in/rs/legislation/bills`): `http=200`, `tls_verified=True`, `content_retrieved=True`, `content_extracted=False`, `sync_completed=False`, `last_live_success_at=None`, `last_verified_sync_at=None`, `extraction_status=SPA_EXTRACTION_UNAVAILABLE`, `op_status=DEGRADED`.

Verification of `VERIFIED_EMPTY` vs extraction failure (both via unit tests `TestC4SyncStatusAndTimestamps` and code review of [`services/monitoring/source_registry.py:459-560`](../services/monitoring/source_registry.py#L459-L560) and [`services/monitoring/source_registry.py:65-200`](../services/monitoring/source_registry.py#L65-L200)):
- **`VERIFIED_EMPTY`** (`empty_result_verified=True`, `content_extracted=True`, `tls_verified=True`, `sync_completed=True`): advances `last_verified_sync_at` and `last_live_success_at` and classifies operational health as `LIVE` (`"Verified zero-new-record check completed ..."`).
- **`SPA_EXTRACTION_UNAVAILABLE` / `EXTRACTION_FAILED`** (`content_extracted=False`, `sync_completed=False`, `empty_result_verified=False`): preserves prior timestamps (`None` if never synced) and classifies as `DEGRADED`.
- **`self_check` (`enable_live_fetch=False`)**: writes `last_success_at` / `last_checked_at` / `last_attempted_at` only; returns early at [`services/monitoring/source_registry.py:422-432`](../services/monitoring/source_registry.py#L422-L432) without modifying `tls_verified`, `tls_degraded`, `last_live_success_at`, `last_verified_sync_at`, or `last_connector_error`.

### 3.3 Synchronization Observations (Pre-Existing / Low)
- **`SYNC-1` (`Low` / Pre-Existing Audit `M-6`) — Quarantined PRS Rules Re-Fire `NEW_BILL` Quarantine Events:** [`services/monitoring/central_monitor.py:184-240`](../services/monitoring/central_monitor.py#L184-L240) loads `BillRepository` and `LiveKnowledgeRepository`, not `quarantine/`. Repeated runs emit `0` `bill_versions` and `0` live-record updates, but the 4 PRS Rules still re-enter `UpdateProcessor._process_new_bill()` -> `quarantine_record()` (`occurrences += 1`).
- **`SYNC-2` (`Low`) — `MonitoringRunner._check_source()` Alert Pipeline Isolation:** [`services/monitoring/monitoring_runner.py:227`](../services/monitoring/monitoring_runner.py#L227) instantiates `AlertPipelineService()` without passing isolated `tmp_path` repositories. No alerts were written during our isolated checks (`storage/alerts/` remained at `705` files), because no watchlists matched the test events, but future test watchlists could trigger un-isolated alert persistence unless `MonitoringRunner` propagates isolation into `AlertPipelineService`.

---

## 4. API Security Verification (`POST /api/v1/monitoring/sync-live`)

### 4.1 Exhaustive Adversarial Test Matrix (DEV & PROD Auth Providers)
Testing via FastAPI `TestClient(app)` against an isolated `tmp_path` `MonitoringRunner` (with spy `source_overrides` proving whether live synchronization executed) across both `DevelopmentAuthProvider` and `ProductionAuthProvider`:

| Test Case | Request Headers / Credential | Expected | Observed (`DEV`) | Observed (`PROD`) | Sync Triggered? | Verdict |
|---|---|---|---|---|---|---|
| `missing_auth` | *(none)* | `401` | `401` | `401` | `False` | **PASS** |
| `dev_headers_only` | `X-Tenant-ID: org_a`, `X-User-ID: u_admin` | `401` | `401` | `401` | `False` | **PASS** |
| `empty_bearer` | `Authorization: Bearer   ` | `401` | `401` | `401` | `False` | **PASS** |
| `malformed_jwt` | `Authorization: Bearer not.a.valid_json_b64` | `401` | `401` | `401` | `False` | **PASS** |
| `tampered_platform_jwt` | Valid `MEMBER` JWT (`iss=legis_saas_auth_engine`) with forged sig | `401` | `401` | `401` | `False` | **PASS** |
| `expired_admin_jwt` | Signed `ADMIN` JWT (`exp = now - 60s`) | `401` | `401` | `401` | `False` | **PASS** |
| `revoked_admin_jwt` | Signed `ADMIN` JWT passed to `revoke_token()` | `401` | `401` | `401` | `False` | **PASS** |
| `forged_jwt_custom_or_missing_iss` | 3-part JWT `{"sub":"attacker","tenant_id":"org_a","role":"ADMIN","exp":9999999999}` with signature `totally_fake_signature` (no `iss`) | `401` | **`200`** | **`200`** | **`True`** | **CRITICAL FAIL (`SEC-V1`)** |
| `colon_plaintext_admin_token` | `Authorization: Bearer attacker:org_a:ADMIN` | `401` | **`200`** | **`200`** | **`True`** | **CRITICAL FAIL (`SEC-V2`)** |
| `valid_viewer_jwt` | Signed `VIEWER` JWT (`org_a`) | `403` | `403` | `403` | `False` | **PASS** |
| `valid_member_jwt` | Signed `MEMBER` JWT (`org_a`) | `403` | `403` | `403` | `False` | **PASS** |
| `cross_tenant_admin_spoof` | Signed `ADMIN` JWT (`org_a`) + `X-Tenant-ID: org_b` | `403` | `403` | `403` | `False` | **PASS** |
| `valid_admin_jwt` | Signed `ADMIN` JWT (`org_a`) + `X-Tenant-ID: org_a` | `200` | `200` | `200` | `True` | **PASS** |
| `valid_owner_jwt` | Signed `OWNER` JWT (`org_a`) + `X-Tenant-ID: org_a` | `200` | `200` | `200` | `True` | **PASS** |

### 4.2 Root Causes of Confirmed API Security Vulnerabilities
1. **`SEC-V1` (`CRITICAL`) — Arbitrary/Forged JWT Signature Bypass for Non-Platform `iss`:**
   - **Location:** [`api/dependencies.py:161-171`](../api/dependencies.py#L161-L171), [`api/auth/provider.py:211-233`](../api/auth/provider.py#L211-L233), and [`api/auth/provider.py:322-370`](../api/auth/provider.py#L322-L370).
   - **Defect:** `require_monitoring_admin()` verifies the HMAC-SHA256 signature **only** when `claims.get("iss") == "legis_saas_auth_engine"`. Thereafter, both `DevelopmentAuthProvider.authenticate()` and `ProductionAuthProvider.authenticate()` base64-decode `parts[1]` without checking `parts[2]`'s cryptographic signature at all. Consequently, any attacker can craft a JWT omitting `iss` (or supplying any `iss` other than `"legis_saas_auth_engine"`), claim `"role": "ADMIN"`, attach any arbitrary string as the signature, and execute `POST /api/v1/monitoring/sync-live` with **`HTTP 200 OK`** in **both `DEV` and `PROD` auth modes**.
2. **`SEC-V2` (`CRITICAL`) — Plaintext Colon-Delimited Token Privilege Escalation:**
   - **Location:** [`api/dependencies.py:146-190`](../api/dependencies.py#L146-L190), [`api/auth/provider.py:239-244`](../api/auth/provider.py#L239-L244), and [`api/auth/provider.py:381-387`](../api/auth/provider.py#L381-L387).
   - **Defect:** `require_monitoring_admin()` only enforces signature checks when `len(raw_token.split(".")) == 3`, and only rejects `current_user.token_issuer == "development_provider"`. Any caller sending `Authorization: Bearer attacker:org_a:ADMIN` falls through to the colon-delimited parser in `DevelopmentAuthProvider` (`token_issuer="dev_token"`) or `ProductionAuthProvider` (`token_issuer="structured_token"`), receives `roles=["ADMIN"]`, passes the `ADMIN`/`OWNER` check, and triggers live synchronization (`HTTP 200 OK`) in both modes.
3. **`SEC-V3` (`HIGH`) — Privileged Sync Audit Log Persistence Silently Fails on Every Call:**
   - **Location:** [`api/routers/monitoring.py:1468-1493`](../api/routers/monitoring.py#L1468-L1493).
   - **Defect:** The audit logging block imports `from schemas.saas import AuditEventType, AuditLogEntry`. No `schemas/saas.py` module exists in the repository (the actual audit schema is [`schemas/audit_log.py`](../schemas/audit_log.py) with `AuditLogEntry(tenant_id, user_id, action, resource, resource_id, ...)`). Every `POST /api/v1/monitoring/sync-live` call raises `ModuleNotFoundError`, which is silently swallowed by `except Exception: pass`, leaving zero audit trail for privileged sync invocations.
4. **Observation on `POST /api/v1/monitoring/check`:** [`api/routers/monitoring.py:930-952`](../api/routers/monitoring.py#L930-L952) remains unauthenticated, but executes `monitoring_runner.run_once(trigger="manual_api")` with `enable_live_fetch=False` (`self_check` mode only), so it cannot trigger live external scraping or erase live `tls_degraded` / error telemetry.

---

## 5. Test Failure Investigation: `tests/test_monitoring_api.py::test_monitoring_changes_feed`

### 5.1 Observed Failure & Command
Running `.\.venv\Scripts\pytest.exe tests/test_monitoring_api.py::test_monitoring_changes_feed -vv` failed at [`tests/test_monitoring_api.py:195`](../tests/test_monitoring_api.py#L195):
```
tests\test_monitoring_api.py:195: in test_monitoring_changes_feed
    assert "severity" in event
E   AssertionError: assert 'severity' in {'event_id': '2c09292e-427d-4879-99bc-379cfd3ccc59', 'bill_id': 'telangana-vs-bill-2-2026', 'bill_title': 'The Greater Hyderabad Municipal Corporation (Amendment) Bill, 2026', 'jurisdiction': 'state', 'state': 'Telangana', 'source_id': 'state_telangana', 'event_type': 'DATE_CHANGED', 'field_name': 'passage_date', 'old_value': None, 'new_value': '2026-01-02', 'detected_at': '2026-11-30T12:54:42.973512+00:00', 'source_reference': 'https://legislature.telangana.gov.in/billsActs', 'confidence': 1.0, 'error_message': None, 'epistemic_status': 'DERIVED', 'provenance': {'source_id': 'state_telangana', 'source_reference': 'https://legislature.telangana.gov.in/billsActs', 'detected_at': '2026-11-30T12:54:42.973512+00:00', 'verification_status': 'SYSTEM_DETECTED', 'retrieval_method': 'automated_scraper', 'document_identifier': 'telangana-vs-bill-2-2026'}, 'previous_version_available': False, 'current_version_available': True}
================== 1 failed, 5 warnings in 128.07s (0:02:08) ==================
```

### 5.2 Forensic Root-Cause Determination (Pre-Existing vs Task 1.20B-A)
1. **Original Test Contract (`git log -p tests/test_monitoring_api.py`):** Commit `2277828` (`2026-09-26`) introduced `test_monitoring_changes_feed` asserting `"severity" in event` inside `if data["items"]:`.
2. **Pre-Existing API Schema & Builder (`git show HEAD:api/schemas.py` & `HEAD:api/routers/monitoring.py`):** In `HEAD`, `ChangeEventDetailResponse` (`api/schemas.py:1464-1486`) already omitted `severity`, and `_build_change_detail()` (`api/routers/monitoring.py:800-840`) did not populate `severity` (unlike legacy `MonitoringEventResponse` on `/monitoring/events`). `git diff HEAD` confirms Task 1.20B-A made **zero** edits to `ChangeEventDetailResponse`, `_build_change_detail()`, or `test_monitoring_changes_feed` (the only diff in `tests/test_monitoring_api.py` is isolating `test_monitoring_manual_check` to `tmp_path`).
3. **Why It Surfaced Now:** When `storage/monitoring/change_events/` was empty, `if data["items"]:` skipped line `195` and the test passed vacuously. Once Task 1.19.1 live runs on `2026-11-30T12:04Z–12:54Z` populated `1,261` event files (including event `2c09292e-427d-4879-99bc-379cfd3ccc59` on `telangana-vs-bill-2-2026`), `data["items"]` became non-empty and exposed the pre-existing schema omission — already recorded prior to Task 1.20B-A in [`docs/TASK_1_20A_LEGISLATIVE_INGESTION_INTEGRITY_AUDIT.md`](TASK_1_20A_LEGISLATIVE_INGESTION_INTEGRITY_AUDIT.md#L376) (Finding `M-9`).

**Determination:** **100% Genuinely Pre-Existing**; completely unaffected by Task 1.20B-A. Left untouched as instructed.

---

## 6. Integrity Safeguards & Analytical Firewall Verification

Non-mutating checks executed before and after all verification commands confirmed 100% immutability across all protected production artifacts:

| Protected Artifact / Invariant | Expected Value | Observed Pre-Check | Observed Post-Check | Status |
|---|---|---|---|---|
| `docs/production_baseline.json` (SHA-256) | `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` | `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` | `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` | **EXACT MATCH** |
| `storage/monitoring/source_registry_state.json` (SHA-256) | `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` | `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` | `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` | **UNCHANGED** |
| `storage/live_knowledge/stats.json` (SHA-256) | `913fc2b12669e3461b710d8fdaa29bcd59916551ef91d8d5111d85badde231b5` | `913fc2b12669e3461b710d8fdaa29bcd59916551ef91d8d5111d85badde231b5` | `913fc2b12669e3461b710d8fdaa29bcd59916551ef91d8d5111d85badde231b5` | **UNCHANGED** |
| `storage/live_knowledge/index.json` (SHA-256) | `7e6a3876dff8e912292354d8807da7bb43175318c312f785b10453721abe4b04` | `7e6a3876dff8e912292354d8807da7bb43175318c312f785b10453721abe4b04` | `7e6a3876dff8e912292354d8807da7bb43175318c312f785b10453721abe4b04` | **UNCHANGED** |
| Central Stock Predictions (`data/local_dev.sqlite`) | `4,700` | `4,700` | `4,700` | **INTACT** |
| State Stock Predictions (`data/local_dev.sqlite`) | `0` | `0` | `0` | **INTACT** |
| Live Knowledge Records (`storage/live_knowledge/records/*.json`) | `113` (`113/113 KNOWLEDGE_ONLY`) | `113` (`{'KNOWLEDGE_ONLY': 113}`) | `113` (`{'KNOWLEDGE_ONLY': 113}`) | **INTACT** |
| Forensic Version Files (`ts-1` / `ts-2` / `change_events` / `runs` / `alerts`) | Preserved | `60` / `182` / `1,261` / `36` / `705` | `60` / `182` / `1,261` / `36` / `705` | **PRESERVED** |
| Task 1.20B-A Regression Suite (`test_task_1_20b_a_security_and_identity.py`) | `18` passed | — | **`18 passed in 15.03s`** | **PASS** |

---

## 7. Reproducible Verification Commands & Unresolved Issues

### 7.1 Commands Executed During Independent Verification
```powershell
# 1. Task 1.20B-A regression suite (18 tests)
.\.venv\Scripts\pytest.exe tests/test_task_1_20b_a_security_and_identity.py -v

# 2. Pre-existing test failure investigation + git forensic origin
.\.venv\Scripts\pytest.exe tests/test_monitoring_api.py::test_monitoring_changes_feed -vv
git log -n 3 --oneline -- tests/test_monitoring_api.py api/schemas.py api/routers/monitoring.py
git diff HEAD -- tests/test_monitoring_api.py

# 3. Codebase insecure-TLS scan + baseline & storage SHA-256 + SQLite predictions check
.\.venv\Scripts\python.exe -c "..." # (AST/line scan across all .py files + SHA-256 + read-only sqlite3)

# 4. Strict TLS context, verified_intermediates.pem SHA-256/AIA/non-self-signed verification,
#    live 6-host + preview subdomain handshakes, hostname mismatch (code 62), and missing-intermediate (code 20)
.\.venv\Scripts\python.exe -c "..."

# 5. Live Telangana billsActs fetch + Discovery/Dossier/Watchlist/Corporate Exposure reference checks
.\.venv\Scripts\python.exe -c "..."

# 6. Isolated live Sansad LS/RS SPA probes + scripts/reconcile_telangana_identity.py --live-rehearsal + 3-run AP collision check
.\.venv\Scripts\python.exe -c "..."

# 7. Adversarial 14-case x 2-provider API security test against POST /api/v1/monitoring/sync-live
.\.venv\Scripts\python.exe -c "..."
```

### 7.2 Consolidated Unresolved Issues Requiring Attention Before Sign-Off

| ID | Severity | Component | Description & Verification Impact | Recommended Action |
|---|---|---|---|---|
| **`SEC-V1`** | **CRITICAL** *(Blocker)* | [`api/dependencies.py:161`](../api/dependencies.py#L161), [`api/auth/provider.py:211,322`](../api/auth/provider.py#L211) | `require_monitoring_admin` only checks HMAC-SHA256 when `iss == "legis_saas_auth_engine"`. Forged 3-part JWTs with missing/custom `iss` and `"role": "ADMIN"` succeed (`HTTP 200 OK`) and trigger live sync in both `DEV` and `PROD`. | Require strict cryptographic signature verification (HMAC-SHA256 or configured JWKS/OIDC signature validation) inside `require_monitoring_admin` / `ProductionAuthProvider` for **every** JWT regardless of `iss`; reject unsigned or unverified-issuer JWTs with `401`. |
| **`SEC-V2`** | **CRITICAL** *(Blocker)* | [`api/dependencies.py:146-190`](../api/dependencies.py#L146-L190), [`api/auth/provider.py:239,381`](../api/auth/provider.py#L239) | Plaintext colon-delimited tokens (`Bearer attacker:org_a:ADMIN`) bypass JWT verification and authenticate as `ADMIN` (`HTTP 200 OK`, triggering live sync) in both `DEV` and `PROD`. | In `require_monitoring_admin` (and `ProductionAuthProvider`), reject non-JWT/structured colon tokens (`len(parts) != 3` or `token_issuer in ("dev_token", "structured_token", "bearer_hash")`) with `401`. |
| **`SEC-V3`** | **HIGH** | [`api/routers/monitoring.py:1468-1493`](../api/routers/monitoring.py#L1468-L1493) | Privileged sync audit logging imports nonexistent `schemas.saas` (`ModuleNotFoundError`) and catches `Exception: pass`, silently discarding all audit entries. | Fix import to [`schemas.audit_log.AuditLogEntry`](../schemas/audit_log.py#L44) with valid constructor fields (`action`, `resource`, `resource_id`, `details`), and log errors explicitly instead of silent `pass`. |
| **`ID-1`** | **MEDIUM** | [`storage/state_corporate_exposure_repository.py:104-118`](../storage/state_corporate_exposure_repository.py#L104-L118) | Direct queries via `CompanyIntelligenceService.get_companies_for_bill("telangana-vs-bill-16-2026")` and `StateCorporateExposureRepository.get_by_bill("telangana-vs-bill-16-2026")` return `0` exposures (vs `5` for `telangana-vs-bill-2-2026`). | Resolve `IdentityReconciliationRegistry.resolve_historical_id(bill_id)` inside `StateCorporateExposureRepository.get_by_bill()` (or `CompanyExposureRepository.get_by_bill()`). |
| **`ID-2`** | **MEDIUM** | [`services/unified_legislative_discovery.py:282-384`](../services/unified_legislative_discovery.py#L282-L384), [`services/bill_dossier_service.py:147-164`](../services/bill_dossier_service.py#L147-L164) | Primary `bill_number`, `status`, and `introduction_date` returned by Discovery and Dossier still show misnumbered baseline values (`L.A. Bill No. 1` / `2`) rather than reconciled official values (`L.A. Bill No. 20` / `16`). | Apply `IdentityReconciliationRegistry.apply_to_known_record()` (in memory only) when building State discovery/dossier views while preserving `bill_id` and baseline files unchanged. |
| **`TLS-1..3`** | **LOW** | [`live_fetchers.py:308-326`](../services/monitoring/live_fetchers.py#L308-L326), [`update_processor.py:426`](../services/monitoring/update_processor.py#L426), [`ingestion/parliament/*`](../ingestion/parliament/connector.py#L167) | (1) `fetch_central_prs` logs detail TLS failure without marking detail fetch unverified; (2) `tls_verified is not False` permits `None`; (3) legacy Parliament connector/downloader use default `httpx` SSL context rather than `build_strict_tls_context()`. | Tighten `tls_verified is True`, propagate `StrictTLSVerificationError` or preserve listing `source_url` on PRS detail TLS failure, and wire `build_strict_tls_context()` into legacy connectors. |
| **`SYNC-1..2`** | **LOW** | [`central_monitor.py:184`](../services/monitoring/central_monitor.py#L184), [`monitoring_runner.py:227`](../services/monitoring/monitoring_runner.py#L227) | `CentralMonitor` re-evaluates the 4 already-quarantined PRS Rules on repeat runs (`M-6`); `MonitoringRunner._check_source()` instantiates un-isolated `AlertPipelineService()`. | Suppress repeat quarantine alerts for unchanged quarantined items (`M-6`) and pass isolated alert repositories or skip `AlertPipelineService` in isolated runs. |
| **`M-9`** | **PRE-EXISTING** | [`api/schemas.py:1464`](../api/schemas.py#L1464), [`tests/test_monitoring_api.py:195`](../tests/test_monitoring_api.py#L195) | `test_monitoring_changes_feed` fails because `ChangeEventDetailResponse` omits `severity` (pre-existing defect unrelated to Task 1.20B-A). | Track separately from Task 1.20B-A per Task 1.20A Finding `M-9`. |

---

*Verification complete. Zero production files, frozen baselines, or storage artifacts were modified. Awaiting operator review and approval before remediation of `SEC-V1`/`SEC-V2`/`SEC-V3` or proceeding to Task 1.20B-B.*
