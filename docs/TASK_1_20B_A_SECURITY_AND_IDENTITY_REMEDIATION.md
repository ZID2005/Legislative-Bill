# TASK 1.20B-A — Security & Legislative Identity Remediation Evidence Report

**Task:** TASK 1.20B-A — Security & Legislative Identity Remediation  
**Scope:** Critical findings C-1, C-2, C-3, and C-4 from [`docs/TASK_1_20A_LEGISLATIVE_INGESTION_INTEGRITY_AUDIT.md`](TASK_1_20A_LEGISLATIVE_INGESTION_INTEGRITY_AUDIT.md), plus `POST /api/v1/monitoring/sync-live` API authorization hardening and legacy test storage-isolation fixes  
**Date Completed:** 2026-11-30  
**Status:** COMPLETE — Verified in isolated test/rehearsal environments; awaiting user review before any Task 1.20B-B work or production storage sync  

---

## 1. Original Audit Findings

From [`docs/TASK_1_20A_LEGISLATIVE_INGESTION_INTEGRITY_AUDIT.md`](TASK_1_20A_LEGISLATIVE_INGESTION_INTEGRITY_AUDIT.md):

| ID | Severity | Finding | Affected Area |
|---|---|---|---|
| **C-1** | Critical | Silent unverified TLS fallback (`ssl._create_unverified_context()`, plus `verify=False` in `ingestion/state/downloader.py`) weakened certificate verification on 4 portals (`sansad.in/ls`, `sansad.in/rs`, `aplegislature.org`, `kla.kar.nic.in`) while still allowing downstream records to be marked `VERIFIED`. | `services/monitoring/live_fetchers.py`, `ingestion/state/downloader.py`, `scripts/test_live_source_connectivity.py`, `services/monitoring/update_processor.py`, `storage/live_knowledge_repository.py` |
| **C-2** | Critical | Title-only deduplication (`if not any(b["title"] == record["title"] for b in bills)`) in `TelanganaSourceAdapter` silently dropped genuine `L.A. Bill No. 1 of 2026` (*The Telangana Municipalities (Fourth Amendment) Bill, 2026*, `Act No. 3 of 2026`) because `L.A. Bill No. 26 of 2026` (`Act No. 25 of 2026`) shares the exact same official title. Downstream `BillIdentityService` Signal 3 (`norm_title + year`) would likewise merge them. | `ingestion/state/adapters/telangana.py`, `services/monitoring/bill_identity.py` |
| **C-3** | Critical | Frozen baseline records `telangana-vs-bill-1-2026` (actually `L.A. Bill No. 20 of 2026`, Hate Speech Bill) and `telangana-vs-bill-2-2026` (actually `L.A. Bill No. 16 of 2026` / `Act No. 17 of 2026`, GST 2nd Amendment) carried misnumbered Bill numbers (`1` and `2`), causing `BillIdentityService` to hijack genuine `L.A. Bill No. 2 of 2026` (*The Greater Hyderabad Municipal Corporation (Amendment) Bill, 2026*, `Act No. 1 of 2026`) onto `telangana-vs-bill-2-2026`, emitting repeated phantom diffs on every sync and accumulating 182 version files on `telangana-vs-bill-2-2026` and 60 version files on `telangana-vs-bill-1-2026`. | `services/monitoring/bill_identity.py`, `services/monitoring/state_monitor.py`, `services/monitoring/update_processor.py`, `storage/monitoring_repository.py`, discovery/dossier/watchlist resolvers |
| **C-4** | Critical | Sansad Lok Sabha and Rajya Sabha SPA probes returned HTTP 200 HTML shells with 0 extracted records yet advanced `last_live_success_at` and reported `LIVE` freshness. Additionally, `freshness_service.py` fell back to `self_check`'s `last_success_at`, and `self_check` runs could overwrite persisted error/TLS state. | `services/monitoring/live_fetchers.py`, `schemas/monitoring.py`, `services/monitoring/base_monitor.py`, `services/monitoring/source_registry.py`, `services/monitoring/monitoring_runner.py`, `services/freshness_service.py` |
| **Sec-1** | High (Section 7) | `POST /api/v1/monitoring/sync-live` lacked explicit admin authentication/RBAC guards, allowing unauthenticated or ordinary users to trigger live external scraping and storage mutations, and exposed raw exception strings on failure. | `api/dependencies.py`, `api/routers/monitoring.py`, `api/schemas.py` |
| **Test-1** | High (Section 8) | Legacy monitoring tests (`tests/test_legislative_monitoring.py`, `tests/test_monitoring_failure_injection.py`, `tests/test_monitoring_api.py`) fell back to default production storage directories (`storage/live_knowledge/`, `storage/monitoring/`), risking test-induced mutations of production state. | `tests/test_legislative_monitoring.py`, `tests/test_monitoring_failure_injection.py`, `tests/test_monitoring_api.py` |

---

## 2. Root Causes

1. **C-1 (TLS Verification Failures & Silent Downgrade):**
   - Cryptographic inspection of live TLS handshakes proved that **all 6 legislative portals use publicly trusted WebPKI certificates rooted in Mozilla's `certifi` trust store** (none are self-signed or private NIC CAs):
     - `sansad.in` chains `*.sansad.in` → `GlobalSign GCC R46 OV TLS CA 2025` → `GlobalSign Root R46` (already trusted in `certifi`; failed Python's default context solely because Windows' local OS store had not cached `GlobalSign Root R46`).
     - `aplegislature.org` omits its DigiCert intermediate (`RapidSSL TLS RSA CA G1`, signed by `DigiCert Global Root G2`).
     - `kla.kar.nic.in` omits both Let's Encrypt intermediates (`YR1` and cross-signed `ISRG Root YR`, chaining to `ISRG Root X1`).
   - Instead of loading `certifi` and official missing WebPKI intermediates with strict full-chain validation, `live_fetchers.py` caught `SSLCertVerificationError` and silently retried with an unverified SSL context, while `ingestion/state/downloader.py` passed `verify=False` to `httpx.AsyncClient`.
   - Furthermore, Python 3.14's `ssl.create_default_context()` enables `VERIFY_X509_PARTIAL_CHAIN` by default; leaving that flag enabled would allow bundled intermediates to act as trust anchors without verifying up to a trusted root.

2. **C-2 (Same-Title Telangana Collision):**
   - `TelanganaSourceAdapter.parse_listing_html()` deduplicated rows strictly on exact `title` string equality (`any(b["title"] == record["title"] for b in bills)`), ignoring `bill_number`, `act_number`, `official_source_id`, `chamber`, and `pdf_url`.
   - Downstream `BillIdentityService` matched Signal 3 (`norm_title + year + jurisdiction + state`) without checking whether candidate and known records held contradictory official Bill numbers or Act numbers.

3. **C-3 (Frozen Baseline Misnumbering & Repeated Phantom Diffs):**
   - Immutable frozen baseline entries `telangana-vs-bill-1-2026` and `telangana-vs-bill-2-2026` stored incorrect Bill numbers (`1` and `2`) and stale metadata (`chamber` instead of `house`, synthetic `/bills/detail/...` URLs, wrong introduction dates).
   - `BillIdentityService` matched incoming genuine `L.A. Bill No. 2 of 2026` (GHMC Amendment) by `bill_number=2` onto `telangana-vs-bill-2-2026` (GST Second Amendment) without guarding against substantive title contradiction.
   - `UpdateProcessor` silently no-oped when updating fields on baseline bills (which live in `data/state_bills/` rather than `storage/live_knowledge/`), causing every subsequent sync to re-detect identical diffs against the immutable baseline JSON and append new version files indefinitely.
   - Live knowledge records also lacked persistence of `act_number` / `official_source_id` during `METADATA_CHANGED` processing, which would have re-triggered `act_number` diffs on subsequent runs (caught and fixed during live rehearsal).

4. **C-4 (False Freshness & Conflated Sync Stages):**
   - `MonitoringSource` tracked only `last_checked_at`, `last_success_at`, and `last_live_success_at`, without separating reachability, TLS verification, content retrieval, extraction, and verified sync completion.
   - `fetch_central_sansad_probe()` returned a successful `LiveFetchResult(records=[])`, so `mark_checked()` advanced `last_live_success_at` and `classify_operational_health()` returned `LIVE` despite zero extracted legislative records.
   - `freshness_service.py` fell back to `s.last_success_at` (which `self_check` updated), masking unsynchronized sources.

5. **Sec-1 (`POST /api/v1/monitoring/sync-live`):**
   - The route depended only on `get_monitoring_runner` with no authentication or RBAC dependency, while `get_current_user` allowed unauthenticated dev bypass when `Authorization` was omitted.

6. **Test-1 (Legacy Test Storage Leakage):**
   - Tests instantiating `MonitoringRunner()` / `UpdateProcessor()` with mocked or default repositories implicitly constructed `LiveKnowledgeRepository()` and `MonitoringSourceRegistry()` pointing at production `storage/`.

---

## 3. Exact Files Created and Modified

### Files Created (7)
- [`config/certs/verified_intermediates.pem`](../config/certs/verified_intermediates.pem) — Verified bundle of 3 non-self-signed public WebPKI intermediate CA certificates (DigiCert RapidSSL G1, Let's Encrypt YR1, ISRG Root YR cross-signed by ISRG Root X1).
- [`config/certs/MANIFEST.json`](../config/certs/MANIFEST.json) — Cryptographic audit manifest with AIA URLs, SHA-256 DER fingerprints, subjects, issuers, validity periods, and `is_self_signed: false` proofs.
- [`services/monitoring/tls_policy.py`](../services/monitoring/tls_policy.py) — Fail-closed `build_strict_tls_context()`, `ConnectorFailureCategory`, `StructuredConnectorError`, `ConnectorFetchError`, `StrictTLSVerificationError`, and SSL verification detail extraction.
- [`config/identity_reconciliation.json`](../config/identity_reconciliation.json) — Auditable C-3 errata (`REC-TS-2026-001`, `REC-TS-2026-002`) and collision-safe canonical ID allocations (`ALLOC-TS-2026-001`, `ALLOC-TS-2026-002`) with authoritative source citations.
- [`services/monitoring/identity_reconciliation.py`](../services/monitoring/identity_reconciliation.py) — `IdentityReconciliationRegistry` & singleton loader providing non-mutating overlays, disavowals, alias lookup, and collision-free ID allocation.
- [`scripts/reconcile_telangana_identity.py`](../scripts/reconcile_telangana_identity.py) — Read-only dry-run migration generator, forensic version-file classifier, historical reference scanner, rollback guide, and isolated temporary-directory two-run rehearsal runner.
- [`tests/test_task_1_20b_a_security_and_identity.py`](../tests/test_task_1_20b_a_security_and_identity.py) — Comprehensive 18-test isolated regression suite covering C-1, C-2, C-3, C-4, API RBAC/tenant security, storage isolation, frozen baseline hash, and analytical firewall invariants.

### Files Modified (23)
- **C-1 & C-4 (TLS Policy, Stage Telemetry, Registry & Freshness):**
  - [`services/monitoring/live_fetchers.py`](../services/monitoring/live_fetchers.py)
  - [`ingestion/state/downloader.py`](../ingestion/state/downloader.py)
  - [`scripts/test_live_source_connectivity.py`](../scripts/test_live_source_connectivity.py)
  - [`schemas/monitoring.py`](../schemas/monitoring.py)
  - [`services/monitoring/base_monitor.py`](../services/monitoring/base_monitor.py)
  - [`services/monitoring/source_registry.py`](../services/monitoring/source_registry.py)
  - [`services/monitoring/monitoring_runner.py`](../services/monitoring/monitoring_runner.py)
  - [`services/monitoring/central_monitor.py`](../services/monitoring/central_monitor.py)
  - [`services/freshness_service.py`](../services/freshness_service.py)
- **C-2 & C-3 (Telangana Deduplication, Identity Precedence, Non-Mutating Overlays & Reference Resolution):**
  - [`ingestion/state/adapters/telangana.py`](../ingestion/state/adapters/telangana.py)
  - [`services/monitoring/bill_identity.py`](../services/monitoring/bill_identity.py)
  - [`storage/monitoring_repository.py`](../storage/monitoring_repository.py)
  - [`services/monitoring/state_monitor.py`](../services/monitoring/state_monitor.py)
  - [`services/monitoring/change_detector.py`](../services/monitoring/change_detector.py)
  - [`services/monitoring/update_processor.py`](../services/monitoring/update_processor.py)
  - [`storage/live_knowledge_repository.py`](../storage/live_knowledge_repository.py)
  - [`services/unified_legislative_discovery.py`](../services/unified_legislative_discovery.py)
  - [`services/bill_dossier_service.py`](../services/bill_dossier_service.py)
  - [`services/watchlist_service.py`](../services/watchlist_service.py)
- **Sec-1 (API Auth, RBAC, Tenant Isolation & Schema Telemetry):**
  - [`api/dependencies.py`](../api/dependencies.py)
  - [`api/routers/monitoring.py`](../api/routers/monitoring.py)
  - [`api/schemas.py`](../api/schemas.py)
- **Test-1 (Legacy Test Storage Isolation):**
  - [`tests/test_legislative_monitoring.py`](../tests/test_legislative_monitoring.py)
  - [`tests/test_monitoring_failure_injection.py`](../tests/test_monitoring_failure_injection.py)
  - [`tests/test_monitoring_api.py`](../tests/test_monitoring_api.py)

---

## 4. Implementation Details

### 4.1 C-1 — Strict Fail-Closed TLS Verification
- `services/monitoring/tls_policy.py` implements `build_strict_tls_context()`:
  - Enforces `ctx.verify_mode = ssl.CERT_REQUIRED`, `ctx.check_hostname = True`, `ctx.minimum_version = ssl.TLSVersion.TLSv1_2`.
  - Explicitly clears `ssl.VERIFY_X509_PARTIAL_CHAIN` (`ctx.verify_flags &= ~ssl.VERIFY_X509_PARTIAL_CHAIN`) so intermediate certificates can **never** serve as trust anchors — every leaf certificate must verify cryptographically up to a trusted root in the OS store or Mozilla `certifi`.
  - Loads OS default CAs, `certifi.where()`, and `config/certs/verified_intermediates.pem` (3 verified public WebPKI intermediates).
- `services/monitoring/live_fetchers.py` (`_http_get()`):
  - Rejects any caller-supplied `ssl_context` that does not satisfy `CERT_REQUIRED` and `check_hostname=True`.
  - Completely eliminates unverified SSL fallback and retries with verification disabled.
  - Wraps SSL/TLS failures into `StrictTLSVerificationError` carrying a `StructuredConnectorError` with `source_id`, `failure_category`, `certificate_verification_result`, `timestamp`, `attempted_endpoint`, `retry_info` (`retried_with_unverified_tls: False`), and `stage_telemetry`.
- `BaseMonitor.check()` treats `StrictTLSVerificationError` as `non_retryable=True` and aborts immediately without retry.
- `UpdateProcessor` and `LiveKnowledgeRepository.update_live_status()` enforce a strict verification gate: records with `tls_verification_failed=True` are quarantined (`TLS_VERIFICATION_FAILED`), and records with `tls_verified=False` or `tls_degraded=True` can **never** receive `LiveStatus.VERIFIED` or a `verified_at` timestamp.
- `ingestion/state/downloader.py` replaces `verify=False` with `verify=build_strict_tls_context()`.

### 4.2 C-2 — Authoritative Telangana Deduplication
- `ingestion/state/adapters/telangana.py` extracts and preserves:
  - Original official title (no destructive normalization on stored title), official `bill_number`, `act_number` (parsed from the Gazette/Act column), `official_source_id` (SHA-256 digest of preview token or doc path), accurate chamber (`L.A.` → `vidhan_sabha`, `L.C.` → `vidhan_parishad`), `source_url`, `pdf_url`, `document_type`, and distinct `introduction_date`, `passage_date`, `assent_date`, `gazette_date`.
  - Preserves backward-compatible parsing for legacy 6-column tables (verified by `test_telangana_adapter_parsing`) while applying full 7-column official `billsActs` extraction when `la_in_col1` is present.
- Title-only deduplication is replaced on both table and anchor extraction paths by `evaluate_deduplication_decision()` in `services/monitoring/bill_identity.py`:
  1. Distinct jurisdiction, state, legislative year, or chamber → `KEEP_SEPARATE`.
  2. Distinct official Bill numbers → `KEEP_SEPARATE` (`DISTINCT_OFFICIAL_BILL_NUMBERS`), even with 100% identical titles.
  3. Distinct official Act numbers → `KEEP_SEPARATE` (`DISTINCT_OFFICIAL_ACT_NUMBERS`).
  4. Matching official Bill number + year (without contradictory title) or matching Act number or matching `official_source_id + normalized_title` → `DEDUPLICATED`.
  5. Every `KEEP_SEPARATE` and `DEDUPLICATED` decision is logged with full matching evidence and recorded in `adapter.last_dedup_decisions`.

### 4.3 C-3 — Historical Identity Reconciliation & Precedence Strategy
- **Immutable Baseline Preservation:** `docs/production_baseline.json` and `data/state_bills/` are untouched on disk.
- **Explicit Auditable Reconciliation Layer (`config/identity_reconciliation.json` + `services/monitoring/identity_reconciliation.py`):**
  - Maps misnumbered historical records (`telangana-vs-bill-1-2026` → canonical `telangana-vs-bill-20-2026`; `telangana-vs-bill-2-2026` → canonical `telangana-vs-bill-16-2026`) in memory with explicit `disavowed_bill_numbers` (`1/2026`, `2/2026`), authoritative source URL/row citations, and written rationale.
  - Allocates collision-free canonical IDs (`telangana-la-bill-1-2026`, `telangana-la-bill-2-2026`) for genuine `L.A. Bill No. 1` and `L.A. Bill No. 2` of 2026.
- **Defensible Identity Resolution Precedence (`BillIdentityService.match_candidate`):**
  1. **Precedence 1 (Canonical ID / Reconciled Alias):** Honors `disavowed_bill_numbers` and enforces substantive title contradiction guard (`titles_substantively_contradict`, threshold `< 0.30` overlap on non-boilerplate same-script tokens). Contradictory collisions quarantine as `IDENTITY_UNCERTAIN`.
  2. **Precedence 2 (Official Bill Number + Year + Jurisdiction + State):** Respects disavowals, chamber, Act number, and substantive title contradiction guard (prevents hijack even without a pre-registered erratum).
  3. **Precedence 3 (Official Act Number + Jurisdiction + State):** Blocked if Bill numbers or substantive titles contradict.
  4. **Precedence 4 (Normalized Title + Year + Jurisdiction + State):** **Strictly blocked** if candidate and known records have conflicting official Bill numbers, Act numbers, or chambers (downstream C-2 protection). Ambiguous multi-candidate matches quarantine as `IDENTITY_UNCERTAIN`.
  5. **Precedence 5 (Ambiguous / Insufficient Signals):** Quarantines as `IDENTITY_UNCERTAIN` rather than guessing or merging.
  6. **Precedence 6:** Validated distinct authoritative signals → `NEW_BILL`.
- **Non-Mutating Baseline Overlays & Idempotency:**
  - `MonitoringRepository` stores observed live field/document updates for frozen baseline bills under `storage/monitoring/baseline_overlays/<bill_id>.json` without touching frozen baseline files.
  - `StateMonitor._load_known_state_bills()` normalizes `chamber` → `house`, applies `IdentityReconciliationRegistry`, overlays persisted `baseline_overlays`, and unpacks `act_number`/`official_source_id` from `LiveKnowledgeRecord.extra`.
  - `UpdateProcessor._update_live_knowledge_field()` persists `act_number`, `official_source_id`, `bill_number`, `house`, `year`, `document_type` on existing live records so identical subsequent sync runs produce **0 diffs and 0 new version files**.
- **Historical Reference Continuity:** `UnifiedLegislativeDiscoveryService`, `BillDossierService`, and `WatchlistService` resolve both legacy IDs (`telangana-vs-bill-1-2026`, `telangana-vs-bill-2-2026`) and reconciled canonical IDs (`telangana-vs-bill-20-2026`, `telangana-vs-bill-16-2026`) seamlessly while surfacing reconciliation provenance (`identity_reconciliation_id`, `reconciled_canonical_bill_id`).

### 4.4 C-4 — Truthful Stage Separation, Timestamps & Operational Health
- `LiveFetchResult`, `MonitorResult`, and `MonitoringSource` now cleanly separate 8 execution stages (`connection_attempted`, `endpoint_reachable`, `tls_verified`, `content_retrieved`, `content_extracted`, `records_discovered`, `records_validated`, `sync_completed`, plus `empty_result_verified`) and persist 5 independent timestamps:
  - `last_attempted_at`
  - `last_connected_at`
  - `last_content_retrieved_at`
  - `last_extracted_at`
  - `last_verified_sync_at` (kept synchronized with `last_live_success_at`)
- `MonitoringSourceRegistry.mark_checked()` and `classify_operational_health()` enforce:
  - `last_verified_sync_at` / `last_live_success_at` advance **only** when `live_check_performed=True`, `tls_verified=True`, `sync_completed=True`, and either `records_discovered > 0` (`content_extracted=True`) or `empty_result_verified=True`.
  - Empty SPA probes (`extraction_status="SPA_EXTRACTION_UNAVAILABLE"`, `content_extracted=False`, `sync_completed=False`) advance `last_attempted_at`, `last_connected_at`, and `last_content_retrieved_at`, leave `last_extracted_at` and `last_verified_sync_at` untouched, and classify as `DEGRADED` (never `LIVE`).
  - Failed TLS verification classifies as `UNVERIFIED` (or `DEGRADED` if a prior verified sync existed) and preserves all historical timestamps untouched.
  - `self_check` (`enable_live_fetch=False`) never overwrites `tls_degraded`, `tls_verified`, or persisted live `last_connector_error` / `last_error`.
  - `FreshnessService` uses `last_verified_sync_at or last_live_success_at` (never falling back to `self_check`'s `last_success_at`).

### 4.5 Sec-1 — Securing `POST /api/v1/monitoring/sync-live`
- `api/dependencies.py` introduces `require_monitoring_admin`:
  - Requires a non-empty `Authorization: Bearer <token>` header (HTTP `401` when missing, **even in development mode** — dev anonymous bypass is disabled for this route).
  - Verifies HMAC-SHA256 JWT signatures for tokens issued by `legis_saas_auth_engine` using `JWT_SECRET_KEY` (HTTP `401` on forged/tampered signature or malformed/unparsed `development_provider` tokens).
  - Enforces strict tenant isolation: rejects cross-tenant `X-Tenant-ID` spoofing with HTTP `403` (`TENANT_ISOLATION_VIOLATION`).
  - Enforces administrative RBAC: permits only `OWNER` and `ADMIN` roles; rejects `MEMBER` and `VIEWER` with HTTP `403`.
- `api/routers/monitoring.py` attaches `require_monitoring_admin` to `POST /api/v1/monitoring/sync-live`, emits structured audit logs (`user_id`, `tenant_id`, `role`, `run_id`, `status`), and returns sanitized client errors on failure without leaking stack traces or internal paths.

---

## 5. TLS Verification Evidence

### 5.1 Codebase-Wide Static Scan for Insecure TLS
Verified via automated AST/regex scan across all `.py` files outside `tests/` and `docs/`:
- `_create_unverified_context`: **0 matches**
- `verify=False`: **0 matches**
- `CERT_NONE`: **0 matches**
- `check_hostname=False`: **0 matches**
- `allow_tls_fallback`: **0 matches**

### 5.2 Verified Public WebPKI Intermediate CA Bundle (`config/certs/verified_intermediates.pem`)
Every certificate in the bundle was verified as non-self-signed (`is_self_signed: false`) and chains cryptographically to a Mozilla `certifi` root with `VERIFY_X509_PARTIAL_CHAIN` **disabled**:

| Label | Subject CN | Issuer CN | Root Anchor (`certifi`) | SHA-256 (DER) | Validity (Not After) | Used By |
|---|---|---|---|---|---|---|
| RapidSSL TLS RSA CA G1 | `RapidSSL TLS RSA CA G1` | `DigiCert Global Root G2` | `DigiCert Global Root G2` | `4422e963ee53cd58cc9f85cd40bf5ffec0095fdf1a154535661c1c06bcadc69b` | `Nov  2 12:24:33 2027 GMT` | `aplegislature.org` |
| Let's Encrypt YR1 | `YR1` | `Root YR` | `ISRG Root X1` | `13949634d99cd6fd6aa80bc034fefacceb1969feef986586713ecdbb05758d3f` | `Sep  2 23:59:59 2028 GMT` | `kla.kar.nic.in` |
| ISRG Root YR (Cross-Signed) | `Root YR` | `ISRG Root X1` | `ISRG Root X1` | `072639d0b140d5bffae16ad9c3f6cc6086040621f51ee61a6d46a8915c07cf76` | `Sep  2 23:59:59 2032 GMT` | `kla.kar.nic.in` |

### 5.3 Live Strict-TLS Full-Chain Verification Results (All 6 Legislative Hosts)
Context configuration verified at runtime: `verify_mode=CERT_REQUIRED (2)`, `check_hostname=True`, `minimum_version=TLSv1.2`, `VERIFY_X509_PARTIAL_CHAIN=False`:

| Host | Result | Protocol | Cipher | Leaf Subject CN | Immediate Issuer CN | Verified Chain Len | Leaf Expires |
|---|---|---|---|---|---|---|---|
| `sansad.in` | **PASS** | `TLSv1.3` | `TLS_AES_256_GCM_SHA384` | `*.sansad.in` (`LOK SABHA SECRETARIAT`) | `GlobalSign GCC R46 OV TLS CA 2025` | `3` | `Jun  4 09:56:51 2027 GMT` |
| `prsindia.org` | **PASS** | `TLSv1.3` | `TLS_AES_256_GCM_SHA384` | `*.prsindia.org` | `RapidSSL TLS RSA CA G1` | `3` | `Feb 14 23:59:59 2027 GMT` |
| `aplegislature.org` | **PASS** | `TLSv1.3` | `TLS_AES_256_GCM_SHA384` | `*.aplegislature.org` | `RapidSSL TLS RSA CA G1` | `3` | `Jun  3 23:59:59 2027 GMT` |
| `kla.kar.nic.in` | **PASS** | `TLSv1.2` | `ECDHE-RSA-AES256-GCM-SHA384` | `kla.kar.nic.in` | `Let's Encrypt YR1` | `4` | `Feb  2 06:56:04 2027 GMT` |
| `niyamasabha.org` | **PASS** | `TLSv1.3` | `TLS_AES_256_GCM_SHA384` | `niyamasabha.org` | `Let's Encrypt YE2` | `4` | `Dec 27 06:25:32 2026 GMT` |
| `legislature.telangana.gov.in` | **PASS** | `TLSv1.3` | `TLS_AES_256_GCM_SHA384` | `*.telangana.gov.in` | `RapidSSL TLS RSA CA G1` | `3` | `Apr 21 23:59:59 2027 GMT` |

### 5.4 Fail-Closed Proof
Verified by `TestC1StrictTLSPolicy`:
- Simulated `ssl.SSLCertVerificationError` triggers immediate `StrictTLSVerificationError` with `urlopen` called **exactly once** (`retry_info.retried_with_unverified_tls=False`, `certificate_verification_result.fallback_attempted=False`).
- `_http_get()` raises `ValueError` if passed an unverified `ssl.SSLContext`.
- `UpdateProcessor` quarantines `tls_verification_failed=True` records and `LiveKnowledgeRepository.update_live_status()` blocks promotion to `VERIFIED` if `tls_verified=False` or `tls_degraded=True`.

---

## 6. Before-and-After Telangana Identity Mapping Table

All official bill numbers, Act numbers, dates, and source IDs verified live over strict TLS from `https://legislature.telangana.gov.in/billsActs` (28 records extracted for 2026):

| Official Title | Official Bill No. / Act No. | Official Source ID | Before Remediation | After Remediation (Canonical ID & Resolution) | Frozen Baseline Record |
|---|---|---|---|---|---|
| *The Telangana Hate Speech and Hate Crimes (Prevention) Bill, 2026* | `L.A. BILL NO.20 OF 2026` (Introduced `2026-03-29`) | `ts-preview:...` (Row 9) | Misnumbered as `L.A. Bill No. 1 of 2026` under `telangana-vs-bill-1-2026`; caused 60 phantom version diffs | Reconciled via `REC-TS-2026-001`: historical alias `telangana-vs-bill-1-2026` ↔ canonical `telangana-vs-bill-20-2026`; disavows `Bill No. 1/2026`; 0 phantom diffs | **Preserved unchanged** |
| *The Telangana Goods and Services Tax (Second Amendment) Bill, 2026* | `L. A. BILL. NO.16 OF 2026` / `Act No. 17 of 2026` (Notified `2026-04-22`) | `ts-preview:...` (Row 13) | Misnumbered as `L.A. Bill No. 2 of 2026` under `telangana-vs-bill-2-2026`; hijacked by GHMC Bill No. 2; 182 version files | Reconciled via `REC-TS-2026-002`: historical alias `telangana-vs-bill-2-2026` ↔ canonical `telangana-vs-bill-16-2026`; disavows `Bill No. 2/2026`; watchlist + 5 corporate exposures remain resolvable | **Preserved unchanged** |
| *The Telangana Municipalities (Fourth Amendment) Bill, 2026* (First 2026 Bill) | `L.A. BILL NO.1 OF 2026` / `Act No. 3 of 2026` (Notified) | `ts-preview:462e74850d85b8a9` (Row 28) | **Silently dropped** by title-only dedup (`telangana.py`) against Bill No. 26 (C-2) | Retained separately (`KEEP_SEPARATE: DISTINCT_OFFICIAL_BILL_NUMBERS`) and allocated collision-free canonical ID `telangana-la-bill-1-2026` (`ALLOC-TS-2026-001`) | N/A (Live discovery only) |
| *The Telangana Municipalities (Fourth Amendment) Bill, 2026* (Later 2026 Bill) | `L. A. BILL. NO.26 OF 2026` / `Act No. 25 of 2026` (Notified) | `ts-preview:8a2ea091aa948b49` | Retained as `telangana-vs-bill-26-2026`, masking Bill No. 1 | Retained distinctly as `telangana-vs-bill-26-2026` (`Act No. 25 of 2026`); never merges with `telangana-la-bill-1-2026` | N/A (Live discovery only) |
| *The Greater Hyderabad Municipal Corporation (Amendment) Bill, 2026* | `L.A. BILL NO.2 OF 2026` / `Act No. 1 of 2026` (Notified) | `ts-preview:ab5c2ca160bbc3ae` (Row 27) | **Swallowed/hijacked** onto `telangana-vs-bill-2-2026` (GST 2nd Amendment) via `bill_number=2` collision (C-3) | Discovered cleanly as distinct entity with collision-free canonical ID `telangana-la-bill-2-2026` (`ALLOC-TS-2026-002`); 0 hijack events on `telangana-vs-bill-2-2026` | N/A (Live discovery only) |

---

## 7. Dry-Run Report, Forensic Version-File Analysis, Isolated Rehearsal & Rollback Procedure

Generated by executing `scripts/reconcile_telangana_identity.py --live-rehearsal` (100% read-only against production storage: `production_storage_mutated: false`).

### 7.1 Historical References Inventory (All Preserved & Verified Resolvable)
- **`telangana-vs-bill-1-2026`:** 6 files under `data/state_bills/` (`metadata`, `knowledge`, `impact_assessments`, quality & provenance reports); 1 row in SQLite `bills`; 0 corporate exposures; 0 watchlist items; 0 stock predictions.
- **`telangana-vs-bill-2-2026`:** 7 files under `data/state_bills/` (including `corporate_exposure/telangana-vs-bill-2-2026.json`); 2 watchlist JSON files (`storage/watchlists/default_tenant/default_user/items/item_e61e119f-53f3-44b9-89b2-44f2327d19cd.json`, `storage/watchlists/indices/bill_index.json`); 1 row in SQLite `bills`; **5 rows** in SQLite `corporate_exposures`; **1 row** in SQLite `watchlist_items` (`e61e119f-53f3-44b9-89b2-44f2327d19cd`); 0 stock predictions.
- **`telangana-vs-bill-26-2026`:** 1 live knowledge record (`storage/live_knowledge/records/c7d4ab0f-cb0c-4464-9e3d-0d0fe7857329.json`).

### 7.2 Forensic Classification of Existing `bill_versions` Files (All Preserved — Zero Deleted)

| Directory | Total Files | Distinct Diff Signatures | Phantom Baseline Schema Mismatch Diffs | Phantom Misnumbering Repeated Diffs | Title-Hijack Collision Artifacts | Genuine Historical Versions | Preservation Status |
|---|---|---|---|---|---|---|---|
| `storage/monitoring/bill_versions/telangana-vs-bill-1-2026/` | **60** | 28 | 14 | 46 | 0 | 0 | **100% PRESERVED** (`PRESERVED_PENDING_EXPLICIT_OPERATOR_APPROVAL`) |
| `storage/monitoring/bill_versions/telangana-vs-bill-2-2026/` | **182** | 39 | 28 | 115 | **39** | 0 | **100% PRESERVED** (`PRESERVED_PENDING_EXPLICIT_OPERATOR_APPROVAL`) |

*Finding:* All 242 files (60 + 182) are forensic artifacts of repeated phantom diffs (`house: None -> vidhan_sabha`, `source_url`, `bill_number`, `status`, dates repeated 7–14× across sync runs) plus 39 title-hijack artifacts on `telangana-vs-bill-2-2026` caused by GHMC Bill No. 2 colliding onto the GST record. None were deleted; they remain intact pending explicit operator sign-off for archival/compaction.

### 7.3 Live Two-Run Isolated Rehearsal Evidence
Executed inside a fresh `tempfile.TemporaryDirectory` seeded with a read-only copy of production `storage/live_knowledge/` (113 records) against the **live** 28-bill Telangana `billsActs` feed over strict TLS:

| Metric | Run 1 (Reconciliation + Discovery) | Run 2 (Identical Input — Idempotency Proof) |
|---|---|---|
| Production storage mutated | `False` | `False` |
| Input Telangana 2026 records extracted | `28` | `28` |
| Live knowledge records count | `113 → 115` (`+2` recovered genuine bills) | `115` (`+0`) |
| Genuine `L.A. Bill No. 1` (`telangana-la-bill-1-2026`) | Discovered (`NEW_BILL`) | Unchanged (`0` diffs) |
| Genuine `L.A. Bill No. 2` (`telangana-la-bill-2-2026`) | Discovered (`NEW_BILL`) | Unchanged (`0` diffs) |
| `L.A. Bill No. 26` (`telangana-vs-bill-26-2026`) | Preserved distinctly | Preserved distinctly |
| Duplicate created for historical Bill 16 / Bill 20 | `False` / `False` | `False` / `False` |
| `changed_bills` / `document_changes` | `23` (one-time `act_number` backfill) / `2` | **`0` / `0`** |
| New events emitted | `27` | **`0`** (`events_after_run1 == events_after_run2 == 27`) |
| New version files on `ts-1` / `ts-2` | Baseline overlays recorded | **`0` / `0`** |
| **Idempotent second run passed** | — | **`True`** |

### 7.4 Rollback Procedure (For Any Future Approved Production Sync)
1. Frozen baseline files (`docs/production_baseline.json`, `data/state_bills/`, `data/local_dev.sqlite`) are **never** modified by the reconciliation layer, so no baseline rollback is needed.
2. Before running any future approved persistent sync against production `storage/`, archive `storage/live_knowledge/` and `storage/monitoring/` to a timestamped backup (`backups/pre_sync_<YYYYMMDDTHHMMSSZ>/`).
3. To roll back: restore `storage/live_knowledge/` and `storage/monitoring/` from the backup archive, remove `storage/monitoring/baseline_overlays/telangana-vs-bill-*.json`, and revert `config/identity_reconciliation.json` via `git`.
4. Re-verify `SHA-256(docs/production_baseline.json) == 50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` and State stock predictions == `0`.

---

## 8. Reproducible Commands & Regression Test Results

### 8.1 Reproducible Verification Commands
```powershell
# 1. Task 1.20B-A dedicated regression suite (18 isolated tests)
.\.venv\Scripts\pytest.exe tests/test_task_1_20b_a_security_and_identity.py -v

# 2. Existing monitoring, freshness, dossier, multi-state, firewall, chaos & API suites (10 suites)
.\.venv\Scripts\pytest.exe tests/test_task_1_19_1_latest_bills_integrity.py tests/test_task_8_26_live_intelligence.py tests/test_legislative_monitoring.py tests/test_monitoring_failure_injection.py tests/test_freshness_service.py tests/test_analytical_firewall_regression.py tests/test_multi_state_expansion.py tests/test_task_8_27_dossier.py tests/test_operational_hardening_chaos.py tests/test_monitoring_api.py -k "not test_ai_monitoring_ask" -v

# 3. Read-only Telangana dry-run report + live strict-TLS isolated two-run rehearsal
.\.venv\Scripts\python.exe scripts/reconcile_telangana_identity.py --live-rehearsal

# 4. Frozen baseline + production storage SHA-256 + analytical firewall check
.\.venv\Scripts\python.exe -c "import hashlib, json, sqlite3; from pathlib import Path; r=Path('.'); print({p: hashlib.sha256((r/p).read_bytes()).hexdigest() for p in ['docs/production_baseline.json','storage/monitoring/source_registry_state.json','storage/live_knowledge/stats.json','storage/live_knowledge/index.json']}); c=sqlite3.connect('file:data/local_dev.sqlite?mode=ro', uri=True); print('PREDICTIONS:', c.execute('SELECT b.jurisdiction, COUNT(p.prediction_id) FROM predictions p JOIN bills b ON p.bill_id=b.bill_id GROUP BY b.jurisdiction').fetchall()); c.close(); print('LIVE_STATS:', json.loads((r/'storage/live_knowledge/stats.json').read_text())['by_analytical_model_status'])"
```

### 8.2 Test Execution Summary

| Suite | Collected / Selected | Passed | Failed | Notes |
|---|---|---|---|---|
| `tests/test_task_1_20b_a_security_and_identity.py` | 18 | **18** | 0 | C-1 (6), C-2 (2), C-3 (3), C-4 (4), API Security (1), Storage Isolation & Firewall (2) |
| `tests/test_multi_state_expansion.py` | 17 | **17** | 0 | Includes Telangana & Kerala adapter parsing + firewall |
| `tests/test_task_1_19_1_latest_bills_integrity.py` | 12 | **12** | 0 | Latest bills integrity, SSRF, quarantine, freshness |
| `tests/test_task_8_26_live_intelligence.py` | 35 | **35** | 0 | LiveKnowledgeRecord firewall, URL validator, UpdateProcessor |
| `tests/test_legislative_monitoring.py` | 48 | **48** | 0 | Isolated from production storage (Test-1 fix) |
| `tests/test_monitoring_failure_injection.py` | 14 | **14** | 0 | Isolated from production storage (Test-1 fix) |
| `tests/test_freshness_service.py` | 14 | **14** | 0 | Freshness rules & strict `last_verified_sync_at` |
| `tests/test_analytical_firewall_regression.py` | 8 | **8** | 0 | 4,700 Central / 0 State / baseline lock |
| `tests/test_task_8_27_dossier.py` | 19 | **19** | 0 | Dossier resolution & reconciliation provenance |
| `tests/test_operational_hardening_chaos.py` | 15 | **15** | 0 | Chaos & operational fault tolerance |
| `tests/test_monitoring_api.py` (`-k "not test_ai_monitoring_ask"`) | 6 (1 deselected) | **5** | **1*** | *Pre-existing unrelated Audit M-9 failure (see below) |
| **Total** | **206** | **205** | **1*** | **0 regressions introduced by Task 1.20B-A** |

#### Pre-Existing Unrelated Failure (Reported Separately, Out of Scope)
- `tests/test_monitoring_api.py::test_monitoring_changes_feed` fails with `AssertionError: assert 'severity' in {...}` because `ChangeEventDetailResponse` in `api/schemas.py` omits `severity` (already documented in Audit 1.20A finding M-9; intentionally untouched to remain strictly within Task 1.20B-A scope).

---

## 9. Synchronization Timestamp & Status Behavior

Verified both via unit tests (`TestC4SyncStatusAndTimestamps`) and live probes against `sansad.in/ls` and `sansad.in/rs`:

| Scenario | `endpoint_reachable` | `tls_verified` | `content_retrieved` | `content_extracted` | `sync_completed` | `last_live_success_at` / `last_verified_sync_at` | Operational Health Status |
|---|---|---|---|---|---|---|---|
| **Live Strict-TLS Sync with Extracted Records** (e.g. Telangana 28 bills) | `True` | `True` | `True` | `True` | `True` | **Advances** | `LIVE` (within freshness window) / `STALE` (outside window) |
| **Valid Verified Empty Check** (`empty_result_verified=True`, `tls_verified=True`, `sync_completed=True`) | `True` | `True` | `True` | `True` | `True` | **Advances** (`extraction_status="VERIFIED_EMPTY"`) | `LIVE` (distinguished cleanly from extraction failure) |
| **Sansad SPA Probe** (`sansad.in/ls` HTTP 200 272,655B; `sansad.in/rs` HTTP 200 211,760B; 0 records) | `True` | `True` | `True` | **`False`** | **`False`** | **NEVER advances** (remains `None` or prior verified timestamp) | **`DEGRADED`** (`SPA_CLIENT_RENDERED_UNEXTRACTED`) |
| **TLS Certificate Failure** (`StrictTLSVerificationError`) | `True` | **`False`** | `False` | `False` | `False` | **NEVER advances** (historical timestamps preserved) | **`UNVERIFIED`** (or `DEGRADED` if prior verified sync existed) |
| **Offline `self_check`** (`enable_live_fetch=False`) | `False` | Unchanged | `False` | `False` | `False` | **NEVER advances**; does NOT wipe persisted `tls_degraded` or error state | Unchanged / `UNVERIFIED` |

---

## 10. API Security Results (`POST /api/v1/monitoring/sync-live`)

Verified via FastAPI `TestClient` against real `api/app.py` with isolated temporary `MonitoringRunner` (`TestSyncLiveAPISecurity::test_sync_live_rejects_unauthenticated_and_ordinary_users_allows_admin`):

| Caller / Request Case | HTTP Status | Result |
|---|---|---|
| Unauthenticated request (no `Authorization` header, even in dev mode) | **`401 Unauthorized`** | Rejected — dev anonymous bypass explicitly disallowed |
| Forged/tampered HS256 JWT signature (`wrong-secret-key`) | **`401 Unauthorized`** | Rejected — cryptographic signature verified |
| Unparsed opaque bearer token (`development_provider`) | **`401 Unauthorized`** | Rejected — verified signed JWT claims required |
| Authenticated `VIEWER` role | **`403 Forbidden`** | Rejected — insufficient administrative privilege |
| Authenticated `MEMBER` role | **`403 Forbidden`** | Rejected — insufficient administrative privilege |
| Authenticated `ADMIN` spoofing foreign `X-Tenant-ID` header | **`403 Forbidden`** | Rejected (`TENANT_ISOLATION_VIOLATION`) |
| Authenticated `ADMIN` (matching tenant) | **`200 OK`** | Authorized — executes isolated sync + writes audit log |
| Authenticated `OWNER` (matching tenant) | **`200 OK`** | Authorized — executes isolated sync + writes audit log |

---

## 11. Production Storage Integrity Results

All protected production storage artifacts were verified **before implementation** and **after running all 206 tests and live rehearsals**:

| Protected File / Artifact | Pre-Implementation SHA-256 / Count | Post-Implementation SHA-256 / Count | Match |
|---|---|---|---|
| `storage/monitoring/source_registry_state.json` | `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` | `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` | **EXACT MATCH** |
| `storage/live_knowledge/stats.json` | `913fc2b12669e3461b710d8fdaa29bcd59916551ef91d8d5111d85badde231b5` | `913fc2b12669e3461b710d8fdaa29bcd59916551ef91d8d5111d85badde231b5` | **EXACT MATCH** |
| `storage/live_knowledge/index.json` | `7e6a3876dff8e912292354d8807da7bb43175318c312f785b10453721abe4b04` | `7e6a3876dff8e912292354d8807da7bb43175318c312f785b10453721abe4b04` | **EXACT MATCH** |
| `storage/live_knowledge/records/*.json` | `113` files | `113` files | **EXACT MATCH** |
| `storage/monitoring/bill_versions/telangana-vs-bill-1-2026/` | `60` files | `60` files | **PRESERVED** |
| `storage/monitoring/bill_versions/telangana-vs-bill-2-2026/` | `182` files | `182` files | **PRESERVED** |

---

## 12. Frozen Baseline Hash Verification

Canonical file: `docs/production_baseline.json`

- **Required SHA-256:** `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7`
- **Pre-Implementation SHA-256:** `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7`
- **Post-Implementation SHA-256:** `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7`
- **Status:** **BYTE-FOR-BYTE UNCHANGED (EXACT MATCH)**

---

## 13. Analytical Firewall Verification

Verified directly against read-only SQLite (`data/local_dev.sqlite`), production `storage/live_knowledge/stats.json`, and `tests/test_analytical_firewall_regression.py` + `tests/test_task_1_20b_a_security_and_identity.py`:

- **Central stock predictions (`predictions JOIN bills WHERE jurisdiction='central'`):** **4,700** (intact)
- **State stock predictions (`predictions JOIN bills WHERE jurisdiction='state'`):** **0** (strict firewall intact)
- **Live knowledge isolation (`by_analytical_model_status`):** **113 / 113 `KNOWLEDGE_ONLY`** (0 modelled)
- **Central / State statutory separation & non-advisory positioning:** Preserved across all discovery, dossier, watchlist, and monitoring codepaths.

---

## 14. Known Limitations & Unresolved Issues

1. **Sansad Lok Sabha / Rajya Sabha SPA Extraction:** Both `sansad.in/ls` and `sansad.in/rs` now pass strict full-chain TLS verification (GlobalSign Root R46 via `certifi`), and truthfully report `DEGRADED` (`SPA_CLIENT_RENDERED_UNEXTRACTED`) instead of falsely advancing `last_live_success_at`. Extracting actual bill rows from the Sansad Angular/SPA backend API requires a dedicated XHR/API connector (deferred beyond Task 1.20B-A).
2. **Production Storage Live Sync & Historical Version Compaction Pending Operator Approval:** In compliance with the mandatory production storage safeguard, no live sync or version-file cleanup has been executed against production `storage/`. When approved by the operator, a timestamped backup followed by a controlled sync will populate `telangana-la-bill-1-2026` and `telangana-la-bill-2-2026` into `storage/live_knowledge/` and persist the one-time baseline overlays. Archiving/compacting the 60 + 182 historical phantom/hijack version files similarly awaits explicit operator approval.
3. **Pre-existing Audit M-9 Failure:** `tests/test_monitoring_api.py::test_monitoring_changes_feed` (`ChangeEventDetailResponse` missing `severity`) predates Task 1.20B-A and remains outside scope.
4. **Deferred to Task 1.20B-B / Task 1.20C (Not Started):** Ingestion-cap remediation (`PRS max_items=20`, `Karnataka limit=25`), processing-counter redesign, full classification remediation, data-freshness UI redesign, persona-aware Source Health UI, and Latest Legislative Developments UI redesign.

---

## 15. Final Acceptance Checklist

- [x] **No unverified TLS context exists in production fetch paths** — verified by AST/regex scan (0 hits) and `TestC1StrictTLSPolicy`.
- [x] **TLS verification failures are explicit and cannot produce `VERIFIED` records** — verified by `StrictTLSVerificationError`, structured `ConnectorError`, `UpdateProcessor` quarantine gate, and `LiveKnowledgeRepository` guard.
- [x] **Strict full-chain TLS restored across all 6 legislative portals using only verified public WebPKI roots/intermediates** — `sansad.in`, `prsindia.org`, `aplegislature.org`, `kla.kar.nic.in`, `niyamasabha.org`, and `legislature.telangana.gov.in` all pass with `VERIFY_X509_PARTIAL_CHAIN=False`.
- [x] **Both same-title Telangana 2026 Bills (`L.A. Bill No. 26` and `L.A. Bill No. 1 / Act No. 3`) are discovered and retained separately** — verified live (28/28 records extracted) and in `TestC2TelanganaTitleDeduplication`.
- [x] **Genuine `L.A. Bill No. 2 of 2026` (GHMC Amendment, `Act No. 1 of 2026`) is recognized without hijacking `telangana-vs-bill-2-2026`** — verified in live isolated rehearsal and `TestC3TelanganaIdentityReconciliation`.
- [x] **Historical references (`telangana-vs-bill-1-2026`, `telangana-vs-bill-2-2026`, watchlist item, 5 corporate exposures) remain resolvable** — verified across `UnifiedLegislativeDiscoveryService`, `BillDossierService`, and `WatchlistService`.
- [x] **Repeated identical synchronizations create zero new diffs or version files** — verified in both unit tests and live 28-bill Telangana rehearsal (Run 2: `0 new, 0 changed, 0 doc, 0 events, 0 versions`).
- [x] **Empty SPA probes (`sansad.in/ls`, `sansad.in/rs`) never advance `last_live_success_at` or claim `LIVE`** — verified live and in `TestC4SyncStatusAndTimestamps`.
- [x] **`POST /api/v1/monitoring/sync-live` enforces admin authentication, JWT signature verification, tenant isolation, and RBAC** — verified (`401`/`403`/`200` matrix) in `TestSyncLiveAPISecurity`.
- [x] **Frozen baseline `docs/production_baseline.json` hash matches exact required SHA-256 before and after** — `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7`.
- [x] **Production storage files (`source_registry_state.json`, `stats.json`, `index.json`, 113 live records, 60 + 182 version files) are completely unmodified** — exact SHA-256 and file-count match verified post-test.
- [x] **Analytical firewall intact** — 4,700 Central stock predictions, 0 State stock predictions, 113/113 `KNOWLEDGE_ONLY`.
- [x] **Stop condition respected** — Task 1.20B-B has NOT been started.
