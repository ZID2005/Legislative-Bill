# TASK 1.20B-A4 — AUDIT INTEGRITY & TOKEN SECURITY HARDENING

**Project:** Seance  
**Scope:** `SEC-A2-V3` and `SEC-A2-V5` (carried over from [`TASK_1_20B_A2_V_INDEPENDENT_SECURITY_VERIFICATION.md`](file:///d:/Legislative-bill/docs/TASK_1_20B_A2_V_INDEPENDENT_SECURITY_VERIFICATION.md))  
**Status:** Complete — Verified across isolated audit lifecycle, token confidentiality, security, SaaS, IDOR, chaos, and analytical firewall suites (`175 passed, 0 failed, 0 skipped`); awaiting review.

---

## 1. Root Cause Analysis (`SEC-A2-V3` & `SEC-A2-V5`)

### 1.1 `SEC-A2-V3` — Privileged Synchronization Executed Before Mandatory Audit Persistence
1. **Execution-before-audit ordering in [`trigger_live_sync`](file:///d:/Legislative-bill/api/routers/monitoring.py#L1476-L1829):** Previously, `trigger_live_sync` invoked `monitoring_runner.run_once(trigger="live_sync_api", live_fetch=True)` first and constructed/persisted `AuditLogEntry` via `eff_audit_repo.log(...)` only *after* synchronization completed.
2. **Unrecorded side effects during audit outages:** When `AuditLogRepository.log(...)` failed (e.g., `OSError`), `trigger_live_sync` returned HTTP `500 AUDIT_PERSISTENCE_FAILED`, **but** `MonitoringRunner.run_once` had already executed live connector checks, updated `source_registry_state.json`, and persisted a `MonitoringRun` record without any audit trail (`runs_persisted_delta=1`).
3. **Missing lifecycle states, durability verification, and correlation-ID deduplication:** There was no `REQUESTED` pre-execution checkpoint on disk (`flush`/`fsync` + read-after-write verification), no unavailability guard on `resolve_privileged_audit_repo` / `audit_repo`, and no deduplication preventing sequential or concurrent duplicate `X-Request-ID` invocations from triggering duplicate privileged sync attempts.

### 1.2 `SEC-A2-V5` — Raw JWT Fragment Logging & Raw Token Redis Blacklist Keys
1. **Token prefix logging in [`infrastructure/cache/provider.py`](file:///d:/Legislative-bill/infrastructure/cache/provider.py):** Both `DevelopmentCacheProvider.revoke_token` (previously line 248) and `ProductionCacheProvider.revoke_token` (previously line 451) logged `"Revoked ...: %s..." % clean[:10]`, emitting the initial 10 characters of the raw JWT (`eyJhbGciOi...`) to application logs.
2. **Raw JWTs stored as Redis blacklist keys and in-memory sets:** `ProductionCacheProvider.is_token_revoked` and `revoke_token` previously used `f"revoked:{clean}"` as the Redis key, storing full bearer JWTs in Redis keyspace, command telemetry, and snapshots. Likewise, `api/auth/provider.py` (`_revoked_tokens: set[str]`) and `DevelopmentCacheProvider._revoked_tokens` held raw token strings in process memory.
3. **Additional token confidentiality gaps uncovered during repo-wide audit:**
   - [`api/middleware/rate_limiter.py`](file:///d:/Legislative-bill/api/middleware/rate_limiter.py#L98-L109) (`_resolve_client_key`) previously sliced `auth.split(" ", 1)[1][:16]` into `auth:{token}` and logged it on `429 RATE_LIMIT_EXCEEDED` warnings.
   - [`config/logging_config.py`](file:///d:/Legislative-bill/config/logging_config.py#L63-L77) (`RedactingFilter`) previously matched only complete 3-segment JWTs, leaving truncated JWT prefixes (`eyJ...`) and non-3-part `Bearer ...` strings unmasked.
   - `ProductionCacheProvider.is_token_revoked` previously returned `False` on Redis errors (`except Exception: return False`), allowing revoked tokens to bypass authentication during Redis outages.

---

## 2. Exact Files Changed

| File | Lines | Summary of Changes |
|---|---|---|
| [`schemas/audit_log.py`](file:///d:/Legislative-bill/schemas/audit_log.py) | [`L28-L30`](file:///d:/Legislative-bill/schemas/audit_log.py#L28-L30) | Added canonical audit lifecycle constants: `AUDIT_LIFECYCLE_REQUESTED = "REQUESTED"`, `AUDIT_LIFECYCLE_SUCCEEDED = "SUCCEEDED"`, `AUDIT_LIFECYCLE_FAILED = "FAILED"`. |
| [`storage/audit_log_repository.py`](file:///d:/Legislative-bill/storage/audit_log_repository.py) | [`L15-L21`](file:///d:/Legislative-bill/storage/audit_log_repository.py#L15-L21), [`L39-L207`](file:///d:/Legislative-bill/storage/audit_log_repository.py#L39-L207) | Added `threading.Lock` synchronization across writes and reads; added `flush()` + `os.fsync()` durability in `log()`; added `verify_entry_persisted()` (read-after-write verification) and `find_by_request_id()` (correlation lookup propagating I/O/JSON corruption errors). |
| [`api/dependencies.py`](file:///d:/Legislative-bill/api/dependencies.py) | [`L472-L503`](file:///d:/Legislative-bill/api/dependencies.py#L472-L503) | Hardened `resolve_privileged_audit_repo()` to handle optional `audit_repo` and return `None` when isolated `AuditLogRepository` construction fails instead of silently falling back to production storage. |
| [`api/routers/monitoring.py`](file:///d:/Legislative-bill/api/routers/monitoring.py) | [`L28-L51`](file:///d:/Legislative-bill/api/routers/monitoring.py#L28-L51), [`L1442-L1829`](file:///d:/Legislative-bill/api/routers/monitoring.py#L1442-L1829) | Enforced pre-execution `REQUESTED` audit persistence + read-after-write confirmation prior to `monitoring_runner.run_once(...)`, post-execution `SUCCEEDED`/`FAILED` outcome recording, `X-Request-ID` sequential and in-flight correlation deduplication (`409 DUPLICATE_REQUEST_CORRELATION_ID`), and accurate `500 AUDIT_PERSISTENCE_FAILED` error reporting (`sync_executed=False` vs `True`). |
| [`infrastructure/cache/provider.py`](file:///d:/Legislative-bill/infrastructure/cache/provider.py) | [`L24-L104`](file:///d:/Legislative-bill/infrastructure/cache/provider.py#L24-L104), [`L302-L762`](file:///d:/Legislative-bill/infrastructure/cache/provider.py#L302-L762) | Removed `clean[:10]` logging and `revoked:{clean}` Redis keys. Added `normalize_auth_token()`, `compute_token_sha256()`, `compute_token_fingerprint()`, `build_revoked_token_key()`, `_sanitize_cache_log_value()`, SHA-256 Redis blacklist keys (`revoked:sha256:<64-hex>`), fail-closed Redis outage handling, and TTL-preserving legacy key compatibility + `migrate_legacy_blacklist_keys()`. |
| [`api/auth/provider.py`](file:///d:/Legislative-bill/api/auth/provider.py) | [`L24-L50`](file:///d:/Legislative-bill/api/auth/provider.py#L24-L50), [`L97-L199`](file:///d:/Legislative-bill/api/auth/provider.py#L97-L199) | Replaced `_revoked_tokens: set[str]` with `_revoked_token_digests: dict[str, float]` (SHA-256 digests with expiry), added `clear_revoked_tokens_for_testing()`, normalized tokens/TTLs, logged safe `token_fp` metadata only, and made `is_token_revoked()` fail closed on cache lookup failure. |
| [`api/middleware/rate_limiter.py`](file:///d:/Legislative-bill/api/middleware/rate_limiter.py) | [`L31-L34`](file:///d:/Legislative-bill/api/middleware/rate_limiter.py#L31-L34), [`L98-L112`](file:///d:/Legislative-bill/api/middleware/rate_limiter.py#L98-L112) | Replaced `auth.split(" ", 1)[1][:16]` with `compute_token_fingerprint(raw_token, length=16)` so `429` logs emit only SHA-256 prefixes. |
| [`config/logging_config.py`](file:///d:/Legislative-bill/config/logging_config.py) | [`L63-L77`](file:///d:/Legislative-bill/config/logging_config.py#L63-L77) | Expanded `RedactingFilter.PATTERNS` to scrub arbitrary `Bearer <token>` values and truncated `eyJ...` JWT prefixes in addition to full 3-part JWTs. |
| [`tests/test_task_1_20b_a2_api_security.py`](file:///d:/Legislative-bill/tests/test_task_1_20b_a2_api_security.py) | [`L618-L650`](file:///d:/Legislative-bill/tests/test_task_1_20b_a2_api_security.py#L618-L650), [`L744-L795`](file:///d:/Legislative-bill/tests/test_task_1_20b_a2_api_security.py#L744-L795) | Updated A2 audit assertions to verify two-phase `REQUESTED -> SUCCEEDED` lifecycle records and confirm `harness.sync_invocations == 0` / zero side effects on pre-execution audit failure. |
| [`tests/test_task_1_20b_a4_audit_and_token_security.py`](file:///d:/Legislative-bill/tests/test_task_1_20b_a4_audit_and_token_security.py) | [`L1-L785`](file:///d:/Legislative-bill/tests/test_task_1_20b_a4_audit_and_token_security.py#L1-L785) | New 18-test verification suite covering pre-execution audit ordering, all audit failure stages, sequential/concurrent correlation deduplication, internal retries, SHA-256 Redis keys, log/exception redaction, TTLs, legacy migration, and Redis outages. |

---

## 3. Audit Lifecycle Before vs. After (`SEC-A2-V3`)

### Before (A2)
```
1. require_monitoring_admin() verifies JWT + tenant + OWNER/ADMIN role
2. monitoring_runner.run_once(...) EXECUTES immediately (writes MonitoringRun & source_registry_state.json)
3. AuditLogRepository.log(SUCCESS/FAILURE) attempted POST-EXECUTION
   └─ If step 3 failed: returned HTTP 500 AUDIT_PERSISTENCE_FAILED, but sync had ALREADY executed with zero audit trail
```

### After (A4)
```
1. require_monitoring_admin() verifies JWT + tenant isolation + OWNER/ADMIN role
   └─ Rejections (401/403) audited immediately; 0 syncs
2. Validate audit repository availability (eff_audit_repo != None and callable(.log))
   └─ Unavailable -> HTTP 500 AUDIT_PERSISTENCE_FAILED (audit_stage="PRE_EXECUTION", sync_executed=False)
3. Correlation-ID deduplication (in-flight _INFLIGHT_SYNC_REQUESTS + persistent find_by_request_id)
   ├─ Existing REQUESTED/SUCCEEDED/FAILED for (tenant_id, X-Request-ID) -> HTTP 409 DUPLICATE_REQUEST_CORRELATION_ID (0 syncs)
   └─ Lookup I/O/corruption error -> HTTP 500 AUDIT_PERSISTENCE_FAILED (0 syncs)
4. Persist initial AuditLogEntry(status="REQUESTED", audit_id="aud_sync_req_<sha256>")
   └─ flush() + os.fsync() + read-after-write verify_entry_persisted()
   └─ Any failure -> HTTP 500 AUDIT_PERSISTENCE_FAILED (audit_stage="PRE_EXECUTION", sync_executed=False)
5. ONLY NOW execute monitoring_runner.run_once(trigger="live_sync_api", live_fetch=True)
   ├─ Unhandled runner exception:
   │    ├─ Persist AuditLogEntry(status="FAILED", initial_audit_id=...)
   │    ├─ If FAILED audit persistence succeeds -> HTTP 500 LIVE_SYNC_EXECUTION_FAILED
   │    └─ If FAILED audit persistence fails    -> HTTP 500 AUDIT_PERSISTENCE_FAILED (sync_executed=True, sync_succeeded=False)
   └─ Runner completes:
        └─ Persist AuditLogEntry(status="SUCCEEDED"|"FAILED", initial_audit_id=..., resource_id=run_id)
           ├─ Confirmed durable -> HTTP 200 MonitoringCheckResponse
           └─ Persistence fails -> HTTP 500 AUDIT_PERSISTENCE_FAILED (audit_stage="POST_EXECUTION", sync_executed=True, run_id=...)
```

---

## 4. Pre-Execution Durability & Failure-Injection Evidence

Verified in [`tests/test_task_1_20b_a4_audit_and_token_security.py`](file:///d:/Legislative-bill/tests/test_task_1_20b_a4_audit_and_token_security.py):

| Scenario Tested | Test Case | Expected Behavior | Observed Result |
|---|---|---|---|
| **Pre-execution record exists before sync starts** | `test_audit_record_exists_on_disk_before_synchronization_starts` | JSONL inspected inside `central_lok_sabha` source callback must already hold `REQUESTED` | **PASS** — Exactly 1 `REQUESTED` record readable on disk during sync; post-sync audit contains `REQUESTED` -> `SUCCEEDED` linked via `initial_audit_id` and `run_id`. |
| **Initial audit write failure (`OSError`)** | `test_initial_audit_failure_results_in_zero_synchronization_calls[os_error]` | HTTP `500 AUDIT_PERSISTENCE_FAILED`, `0` sync calls, storage unchanged | **PASS** — `sync_invocations == 0`, `storage_snapshot()` identical, `audit_stage="PRE_EXECUTION"`, `sync_executed=False`. |
| **Read-after-write confirmation returns `False`** | `test_initial_audit_failure_results_in_zero_synchronization_calls[verify_false]` | HTTP `500 AUDIT_PERSISTENCE_FAILED`, `0` sync calls | **PASS** — `sync_invocations == 0`, `storage_snapshot()` identical, `sync_executed=False`. |
| **Unconfirmed `log()` return (`None`)** | `test_initial_audit_failure_results_in_zero_synchronization_calls[unconfirmed_return]` | HTTP `500 AUDIT_PERSISTENCE_FAILED`, `0` sync calls | **PASS** — `sync_invocations == 0`, `storage_snapshot()` identical, `sync_executed=False`. |
| **Audit repository unavailable / corrupted** | `test_audit_repository_unavailable_blocks_synchronization` (`none_repo`, `missing_log_method`, `corrupted_audit_file`) | HTTP `500 AUDIT_PERSISTENCE_FAILED`, `0` sync calls | **PASS** (`3/3`) — Blocked prior to `run_once`; `sync_invocations == 0`, `sync_executed=False`. |
| **Synchronization execution failures** | `test_synchronization_execution_failures_recorded_with_requested_then_failed_lifecycle` | Unhandled runner error -> `500 LIVE_SYNC_EXECUTION_FAILED`; failed `RunStatus` -> `REQUESTED -> FAILED` | **PASS** — Both paths persisted durable `REQUESTED` then `FAILED` entries linked by `initial_audit_id`. |
| **Final outcome audit failure (post-execution)** | `test_final_outcome_audit_failure_surfaces_accurately_and_preserves_requested_record` | HTTP `500 AUDIT_PERSISTENCE_FAILED`, accurately marks `sync_executed=True`, keeps `REQUESTED` durable | **PASS** — Both post-success (`POST_EXECUTION`) and post-error (`POST_EXECUTION_ERROR`) outages returned `500 AUDIT_PERSISTENCE_FAILED` with `sync_executed=True` and preserved `REQUESTED` on disk. |
| **Duplicate correlation ID (`X-Request-ID`)** | `test_correlation_id_deduplication_sequential_and_concurrent` | Sequential replay and concurrent in-flight collision return `409` with `0` extra syncs or audit rows | **PASS** — Sequential replay and concurrent thread both returned `409 DUPLICATE_REQUEST_CORRELATION_ID`; `sync_invocations` stayed strictly `1` per accepted correlation ID. |
| **Internal connector retries** | `test_internal_connector_retries_create_zero_duplicate_attempt_records` | 2 transient `ConnectionError` retries + 3rd attempt success create strictly `1` `REQUESTED` + `1` `SUCCEEDED` | **PASS** — `sync_invocations == 3`, persisted audit count == `2` (`REQUESTED`, `SUCCEEDED`). |

---

## 5. Token Confidentiality, Redis Key Hashing & Legacy Compatibility (`SEC-A2-V5`)

### 5.1 SHA-256 Redis Blacklist Implementation
Implemented in [`infrastructure/cache/provider.py`](file:///d:/Legislative-bill/infrastructure/cache/provider.py#L47-L92):
- `normalize_auth_token(token)` strips whitespace and any leading `Bearer ` scheme prefix (case-insensitive).
- `compute_token_sha256(token)` computes `hashlib.sha256(clean.encode("utf-8")).hexdigest()` (64 lowercase hex characters).
- `build_revoked_token_key(token)` returns `f"revoked:sha256:{digest}"` with Redis value `"1"` and preserved `ttl_seconds` via `SETEX`.
- Both `api/auth/provider.py` (`_revoked_token_digests`) and `DevelopmentCacheProvider._revoked_tokens` also store 64-character SHA-256 digests with expiry timestamps rather than raw token strings.

### 5.2 Token Redaction Evidence
- **Static repository scan (`test_static_scan_no_raw_token_prefix_logging_or_raw_redis_keys` + `rg`):** Zero occurrences of `clean[:10]`, `f"revoked:{clean}"`, or `auth.split(" ", 1)[1][:16]` remain across `api/`, `infrastructure/`, `services/`, `config/`, `storage/`, `schemas/`, and `utils/`.
- **Runtime log & exception capture (`test_logs_and_exceptions_never_expose_jwt_bearer_or_secrets`):** Exercised `/auth/login`, `/auth/me`, `RateLimitMiddleware` `429` warning logs, `/auth/logout`, `DevelopmentCacheProvider.revoke_token`, and `ProductionCacheProvider` Redis failures carrying embedded `Bearer <jwt>` and `redis://:<password>@...` strings at `DEBUG` through `CRITICAL` levels; zero raw JWTs, prefixes (`[:10]`, `[:16]`, `eyJhbGci`), suffixes (`[-12:]`), signing secrets, or Redis passwords appeared in any log record or `health_check()` payload.
- Logs emit only non-reversible short fingerprints (`token_fp=<12-char sha256>`, `ttl_s=...`, `status=...`).

### 5.3 Legacy Blacklist Compatibility Strategy
Implemented in [`ProductionCacheProvider.is_token_revoked`](file:///d:/Legislative-bill/infrastructure/cache/provider.py#L561-L612) and [`ProductionCacheProvider.migrate_legacy_blacklist_keys`](file:///d:/Legislative-bill/infrastructure/cache/provider.py#L650-L721):
1. **Read-through compatibility (zero invalidation of active revocations):** `is_token_revoked()` checks `revoked:sha256:<digest>` first. If absent and `enable_legacy_revocation_compat=True`, it checks legacy `revoked:<clean>`. When present, it reads the remaining TTL (`TTL`), writes `revoked:sha256:<digest>` with the remaining TTL (`86400` fallback only if persistent `-1`), deletes the legacy raw key, logs only `token_fp` and `status=MIGRATED`, and returns `True` (`401 TOKEN_REVOKED`).
2. **Proactive batch migration:** `migrate_legacy_blacklist_keys()` scans `revoked:*`, skips valid `revoked:sha256:<64-hex>` keys, converts any remaining `revoked:<raw>` keys into `revoked:sha256:<digest>` while preserving TTLs, deletes the raw keys, and logs aggregate counts (`scanned`, `migrated`, `already_hashed`, `expired`) without logging any raw token bytes.
3. **Fail-closed Redis outage policy:** When Redis is configured (`is_configured=True`) and either client creation fails or Redis raises an exception during `is_token_revoked()`, `ProductionCacheProvider` and `api/auth/provider.py` log a safe `token_fp` warning and return `True` (rejecting requests rather than bypassing revocation).

---

## 6. Test Commands & Pass/Fail Counts

All suites executed **after the final code edit** using isolated temporary directories, copied SQLite databases, and an isolated in-memory test Redis implementation (`_InMemoryTestRedis`) — **`175 passed, 0 failed, 0 skipped`**:

1. **Task 1.20B Security & Identity Suites (A4, A3.1, A3, A2, A):**
   ```powershell
   .\.venv\Scripts\python.exe -m pytest tests/test_task_1_20b_a4_audit_and_token_security.py tests/test_task_1_20b_a3_1_env_resolution.py tests/test_task_1_20b_a3_prod_auth_config.py tests/test_task_1_20b_a2_api_security.py tests/test_task_1_20b_a_security_and_identity.py -v
   ```
   - **Result:** **`112 passed, 0 failed, 0 skipped`** (`616.83s`) — `18` A4 + `39` A3.1 + `24` A3 + `13` A2 + `18` A.

2. **Isolated Startup, Headers/RateLimit, SaaS Auth, Infrastructure Providers, Chaos, IDOR, Multitenant, Onboarding & Fail-Closed Scheduler Suites (`run_isolated_pytests.py`):**
   - Executed via `TemporaryDirectory` isolating all `*_DIR` storage roots and copying `data/local_dev.sqlite` across `test_startup_validation.py` (`5`), `test_security_headers_ratelimit.py` (`4`), `test_saas_auth_lifecycle.py` (`4`), `test_saas_infrastructure_providers.py` (`14`), `test_operational_hardening_chaos.py` (`12`), `test_security_idor.py` (`9`), `test_saas_multitenant_e2e.py` (`1`), `test_saas_onboarding_and_lifecycle.py` (`1`), and `test_task_8_23a_redis_fail_closed_scheduler.py` (`9`).
   - **Result:** **`59 passed, 0 failed, 0 skipped`** (`22.37s`, exit code `0`).

3. **Analytical Firewall Regression Suite:**
   ```powershell
   .\.venv\Scripts\python.exe -m pytest tests/test_analytical_firewall_regression.py -v
   ```
   - **Result:** **`4 passed, 0 failed, 0 skipped`** (`190.95s`).

---

## 7. Baseline & Storage Integrity Verification

Verified via read-only hashing and read-only SQLite URI queries (`capture_integrity.py`) before (`integrity_before.json`) and after (`integrity_after.json`) all edits and test runs (`PARITY_MATCH: True`):

| Artifact / Dataset | Before | After | Status |
|---|---|---|---|
| [`docs/production_baseline.json`](file:///d:/Legislative-bill/docs/production_baseline.json) SHA-256 | `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` | `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` | `UNMODIFIED` |
| [`data/local_dev.sqlite`](file:///d:/Legislative-bill/data/local_dev.sqlite) SHA-256 | `bc8f60074b64ca536db7b3db35b1f4d1c87c79bd2ad50edd6bc2dbbec9b08b5f` | `bc8f60074b64ca536db7b3db35b1f4d1c87c79bd2ad50edd6bc2dbbec9b08b5f` | `UNMODIFIED` |
| [`storage/monitoring/source_registry_state.json`](file:///d:/Legislative-bill/storage/monitoring/source_registry_state.json) SHA-256 | `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` | `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` | `UNMODIFIED` |
| [`storage/live_knowledge/stats.json`](file:///d:/Legislative-bill/storage/live_knowledge/stats.json) SHA-256 | `913fc2b12669e3461b710d8fdaa29bcd59916551ef91d8d5111d85badde231b5` | `913fc2b12669e3461b710d8fdaa29bcd59916551ef91d8d5111d85badde231b5` | `UNMODIFIED` |
| [`storage/live_knowledge/index.json`](file:///d:/Legislative-bill/storage/live_knowledge/index.json) SHA-256 | `7e6a3876dff8e912292354d8807da7bb43175318c312f785b10453721abe4b04` | `7e6a3876dff8e912292354d8807da7bb43175318c312f785b10453721abe4b04` | `UNMODIFIED` |
| `storage/audit` (`215` files) | `b6e4469b534eca6569e2b972599868f92b41c7b2152147cb5bb2f184feb943d9` | `b6e4469b534eca6569e2b972599868f92b41c7b2152147cb5bb2f184feb943d9` | `UNMODIFIED` |
| `storage/watchlists` (`1,019` files) | `0b0b67075578a2d28a06faea924c1fb96d2fc74c371f432fe514715e0db8df3b` | `0b0b67075578a2d28a06faea924c1fb96d2fc74c371f432fe514715e0db8df3b` | `UNMODIFIED` |
| `storage/users` (`329` files) | `1ee31b0b5ca6621b54beae31ab6779763a03df2680130d98c55396563cddd481` | `1ee31b0b5ca6621b54beae31ab6779763a03df2680130d98c55396563cddd481` | `UNMODIFIED` |
| `storage/tenants` (`163` files) | `18898718750904855ef2cb2c3ec97d0d46420bc394f7b30442ae14b303273188` | `18898718750904855ef2cb2c3ec97d0d46420bc394f7b30442ae14b303273188` | `UNMODIFIED` |
| `storage/monitoring` (`3,766` files) | `4a7d618d3de87908e05431a25b4976bb6fdf9e093ca35aaec188bc84283e5e08` | `4a7d618d3de87908e05431a25b4976bb6fdf9e093ca35aaec188bc84283e5e08` | `UNMODIFIED` |
| `storage/live_knowledge/records` (`113` files) | `f4943e4c8869a6b4aad1d4e939110e820405e9d05fef2db08427f713cce69bc6` (`113/113` `KNOWLEDGE_ONLY`) | `f4943e4c8869a6b4aad1d4e939110e820405e9d05fef2db08427f713cce69bc6` (`113/113` `KNOWLEDGE_ONLY`) | `UNMODIFIED` |
| SQLite `predictions` & State dir | `4,700` total (`data/state_predictions` absent) | `4,700` total (`data/state_predictions` absent) | `UNMODIFIED` |

---

## 8. Remaining Limitations

1. **In-process in-flight correlation guard & local JSONL sink:** In [`api/routers/monitoring.py`](file:///d:/Legislative-bill/api/routers/monitoring.py#L1442-L1540), `_INFLIGHT_SYNC_REQUESTS` deduplicates concurrent identical `X-Request-ID` requests within a single API worker process, and `AuditLogRepository` persists append-only JSONL files on the local filesystem. Multi-worker deployments running behind a load balancer require shared external/database audit storage and distributed correlation locking (e.g., Redis lock keyed by `(tenant_id, request_id)`) to deduplicate simultaneous identical `X-Request-ID` retries across separate worker processes.
2. **External Redis server not provisioned in local `.venv`:** The workspace virtual environment has `redis` and `fakeredis` packages absent (`NOT_CONFIGURED`); Redis revocation behavior, TTL expiry, legacy key migration, and outage fail-closed paths were verified against an isolated in-memory Redis wire-command test double (`_InMemoryTestRedis`) and unreachable-URL configuration probes.
3. **Post-execution audit persistence failure semantics:** If the pre-execution `REQUESTED` audit record succeeds and `monitoring_runner.run_once(...)` executes, a subsequent audit sink outage cannot roll back external network requests or completed `MonitoringRun` writes; the endpoint returns HTTP `500 AUDIT_PERSISTENCE_FAILED` with `sync_executed=True` while preserving the durable `REQUESTED` record.
4. **Other in-scope exclusions respected:** Production synchronization was not executed; JWT authentication architecture from A3/A3.1, `SEC-A2-V4` (`POST /api/v1/monitoring/check`), Telangana ID-1/ID-2, Task 1.20B-B, and frontend files were not modified.
