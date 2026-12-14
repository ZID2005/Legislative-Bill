# TASK 1.20B-A4-V — INDEPENDENT AUDIT INTEGRITY & TOKEN SECURITY VERIFICATION REPORT

**Audit Target:** Task 1.20B-A4 (`SEC-A2-V3` and `SEC-A2-V5` remediations)  
**Target Files Audited:** [`api/routers/monitoring.py`](file:///d:/Legislative-bill/api/routers/monitoring.py), [`storage/audit_log_repository.py`](file:///d:/Legislative-bill/storage/audit_log_repository.py), [`schemas/audit_log.py`](file:///d:/Legislative-bill/schemas/audit_log.py), [`api/dependencies.py`](file:///d:/Legislative-bill/api/dependencies.py), [`infrastructure/cache/provider.py`](file:///d:/Legislative-bill/infrastructure/cache/provider.py), [`api/auth/provider.py`](file:///d:/Legislative-bill/api/auth/provider.py), [`api/middleware/rate_limiter.py`](file:///d:/Legislative-bill/api/middleware/rate_limiter.py), [`config/logging_config.py`](file:///d:/Legislative-bill/config/logging_config.py), [`api/errors.py`](file:///d:/Legislative-bill/api/errors.py)  
**Audit Date:** 2026-12-02  
**Audit Constraints:** Strictly audit-only — zero edits to application code, configuration, tests, `.env`, frozen baselines, SQLite, or production storage.

> **Overall Independent Verdict: PASS WITH FINDINGS (Single-Node `SEC-A2-V3` & `SEC-A2-V5` Verified; 1 Medium Multi-Worker Limitation + 4 Low Hardening Gaps Identified)**
> 1. **Independently Verified Remediations:** On `POST /api/v1/monitoring/sync-live`, strict pre-execution `REQUESTED` persistence (`write` -> `flush()` -> `os.fsync()` -> `verify_entry_persisted()`) runs after auth/RBAC and correlation checks and strictly **before** `monitoring_runner.run_once(...)` (`18`-step instrumented event trace confirmed). Across **15** failure-injection and concurrency scenarios (including unavailable repo, write/flush/fsync/verification errors, runner crash, post-execution audit outage, `os._exit(99)` crash recovery, 6-thread identical burst, 4-thread distinct burst, and connector retries), initial audit failures always returned HTTP `500 AUDIT_PERSISTENCE_FAILED` with **`0` sync invocations**, and post-execution failures reported `sync_executed=True` without emitting false `SUCCEEDED` records. Across Redis blacklist, edge-token, and 352-line log-redaction probes, Redis keys used `revoked:sha256:<64-hex>` with `"1"` values, Redis outages failed closed (`401 TOKEN_REVOKED`), and normal auth/cache/middleware/migration logs emitted **zero** raw JWTs, prefixes, or secrets.
> 2. **Independent Findings Identified:** Adversarial probing uncovered **1 Medium** multi-worker cross-process TOCTOU deduplication race (`OBS-A4-V1`) and **4 Low** edge-case hardening gaps in legacy Redis migration (`OBS-A4-V2`, `OBS-A4-V3`, `OBS-A4-V4`) and generic unhandled-exception log filtering (`OBS-A4-V5`).

---

## 1. Implementation-Team Claims vs. Independently Reproduced Evidence

| Implementation-Team Claim ([`TASK_1_20B_A4_AUDIT_AND_TOKEN_SECURITY_HARDENING.md`](file:///d:/Legislative-bill/docs/TASK_1_20B_A4_AUDIT_AND_TOKEN_SECURITY_HARDENING.md)) | Independent Verification Method (`A4-V`) | Independently Observed Result | Verdict |
|---|---|---|---|
| Auth/RBAC, availability, deduplication, and `REQUESTED` persistence + `flush`/`fsync`/`verify_entry_persisted` execute strictly before `run_once(...)` | Instrumented call/I/O spy in `verify_a4_independent.py` (`part1_audit.execution_order`) | Reproduced exact 18-step event sequence ending `LOG_REQUESTED_EXIT` -> `VERIFY_aud_sync_req_True` -> `RUN_ONCE_ENTER` (`strict_order_verified=True`). | **VERIFIED** |
| Pre-execution audit failures return `500 AUDIT_PERSISTENCE_FAILED` with `0` syncs; post-execution failures report `sync_executed=True` and keep `REQUESTED` | Independent 15-scenario failure & concurrency suite (`verify_a4_independent.py`) including `write`/`flush`/`fsync`/`verify`/crash injections | **15/15** scenarios matched expectations (`sync_calls=0` on all 8 pre-execution failures; `sync_executed=True` & `false_succeeded_present=False` on post-execution failure & `os._exit(99)`). | **VERIFIED** |
| Correlation-ID deduplication blocks duplicate sequential and concurrent invocations | Thread barrier (`6` threads same ID, `4` threads distinct IDs) + **2 real OS subprocesses** (`worker_probe.py` & `a4_v_supplemental_probes.py`) | In-process 6-thread burst & sequential replay blocked (`1×200`, `5×409`, `sync_calls=1`). Across **2 OS workers**: sequential post-`REQUESTED` blocked (`409`), **but simultaneous pre-write TOCTOU barrier allowed both PIDs (`14892`, `19568`) to return `200` and execute `sync_calls=1` each** (`OBS-A4-V1`). | **VERIFIED IN-PROCESS / GAP MULTI-WORKER (`OBS-A4-V1`)** |
| Redis blacklist stores `revoked:sha256:<64-hex>` with `"1"`, fails closed on outages, and preserves TTLs | `_AdversarialTestRedis` wire/snapshot checks across normal, empty, malformed, Unicode, and 100 KB tokens (`part2_redis_blacklist`) | Keys strictly `revoked:sha256:<64-hex>` (`len=79`), values `"1"`, `0` raw tokens, identical normalization/digests, TTL decay `60s -> 30s -> expired`, outage -> `is_token_revoked=True` / `401 TOKEN_REVOKED`. | **VERIFIED** |
| `migrate_legacy_blacklist_keys()` preserves TTLs, is idempotent, and removes raw keys only after safe replacement | Adversarial migration suite (`part3_legacy_migration` + `clean_mid_migration`) testing expiring, non-expiring, expired, malformed, bytes, falsy `setex`, and mid-batch `ConnectionError` | Expiring TTL (`~1413s`), idempotency (`run2/3 migrated=0`), and `ConnectionError` interruption recovery verified; **3 edge gaps found**: non-expiring (`TTL=-1`) downgraded to `86400s` (`OBS-A4-V3`), falsy `setex=False` deleted raw key (`OBS-A4-V2`), non-UTF-8 `bytes` key aborted scan (`OBS-A4-V4`). | **VERIFIED WITH FINDINGS (`OBS-A4-V2`, `V3`, `V4`)** |
| Zero raw JWTs, Bearer strings, prefixes, or secrets in logs and exceptions | Captured 352 operational log lines + synthetic `api/errors.py:207` `exc_info=True` probe (`part4_log_redaction`) | **0 leaks** in all 352 operational auth/cache/rate-limiter/migration logs (`normal_leaks=[]`). Bonus probe of `RedactingFilter` via `api/errors.py:207` leaked `Exception` args / `redis://user:pass@` (`OBS-A4-V5`). | **VERIFIED IN AUTH/CACHE PATHS (`OBS-A4-V5` NOTED)** |
| Regression suite (`175 passed, 0 failed`) and frozen baseline/storage unchanged | Independent clean re-run of all suites (`task-304`, `task-308`, `task-312`) + byte-for-byte `capture_integrity.py` & `git diff` checks | Reproduced **`112 + 59 + 4 = 175 passed, 0 failed, 0 skipped`**; `INTEGRITY_PARITY=True`, `GIT_STATUS_PARITY=True`, `GIT_DIFF_PARITY=True`. | **VERIFIED** |

---

## 2. Exact Audit Execution Order & Evidence (`PART 1`)

Instrumented inside `verify_a4_independent.py` (`part1_audit.execution_order`) against an unmodified `POST /api/v1/monitoring/sync-live` request (`req_id=a4v-order-001`, HTTP `200 OK`):

```text
 1. AUTH_EXTRACT_BEARER        [api/dependencies.py:618 — require_monitoring_admin]
    (followed inside dependency by ProductionAuthProvider.authenticate, tenant isolation, OWNER/ADMIN RBAC)
 2. RESOLVE_AUDIT_REPO         [api/routers/monitoring.py:1487 — resolve_privileged_audit_repo]
    (+ availability validation at lines 1489-1509; in-flight lock check at lines 1517-1540)
 3. FIND_BY_REQUEST_ID         [api/routers/monitoring.py:1545 — correlation-ID deduplication]
 4. LOG_REQUESTED_ENTER        [api/routers/monitoring.py:1627 -> storage/audit_log_repository.py:66]
 5. FILE_WRITE                 [storage/audit_log_repository.py:76 — f.write(serialized)]
 6. FILE_FLUSH                 [storage/audit_log_repository.py:77 — f.flush()]
 7. OS_FSYNC                   [storage/audit_log_repository.py:78 — os.fsync(f.fileno())]
 8. LOG_REQUESTED_EXIT         [storage/audit_log_repository.py:89]
 9. VERIFY_aud_sync_req_True   [api/routers/monitoring.py:1458 -> storage/audit_log_repository.py:91]
10. RUN_ONCE_ENTER             [api/routers/monitoring.py:1663 -> monitoring_runner.run_once(...)]
11. SOURCE_CALLBACK            [services/monitoring/monitoring_runner.py — central_lok_sabha]
12. RUN_ONCE_EXIT              [monitoring_runner.run_once returned run_id]
13. LOG_SUCCEEDED_ENTER        [api/routers/monitoring.py:1787 -> AuditLogRepository.log]
14. FILE_WRITE                 [storage/audit_log_repository.py:76]
15. FILE_FLUSH                 [storage/audit_log_repository.py:77]
16. OS_FSYNC                   [storage/audit_log_repository.py:78]
17. LOG_SUCCEEDED_EXIT         [storage/audit_log_repository.py:89]
18. VERIFY_aud_sync_out_True   [api/routers/monitoring.py:1458]
```

**Ordering assertion (`strict_order_verified`):** **`True`**. `monitoring_runner.run_once` did not begin until `LOG_REQUESTED_EXIT` (`write` + `flush` + `os.fsync`) and `VERIFY_aud_sync_req_True` both completed.

---

## 3. Failure-Injection & Concurrency Results (`PART 1`)

Executed independently via `verify_a4_independent.py` (`part1_audit.failures`, isolated `TemporaryDirectory` per case):

| # | Required Failure / Concurrency Scenario | HTTP Status | Response `error.code` | `sync_calls` | Observed Audit Trail & Invariants |
|---|---|---|---|---|---|
| 1a | Audit repository `None` | `500` | `AUDIT_PERSISTENCE_FAILED` | `0` | `audit_stage="PRE_EXECUTION"`, `sync_executed=False` |
| 1b | Audit repository missing `.log` | `500` | `AUDIT_PERSISTENCE_FAILED` | `0` | `audit_stage="PRE_EXECUTION"`, `sync_executed=False` |
| 1c | Isolated repo init failure (`resolve_privileged_audit_repo` file collision `[WinError 183]`) | `500` | `AUDIT_PERSISTENCE_FAILED` | `0` | Returned `None` cleanly instead of falling back to production `AUDIT_DIR`; `sync_executed=False` |
| 2 | Initial audit `write()` failure (`OSError`) | `500` | `AUDIT_PERSISTENCE_FAILED` | `0` | `audit_stage="PRE_EXECUTION"`, `sync_executed=False` |
| 3 | Initial audit `flush()` failure (`OSError`) | `500` | `AUDIT_PERSISTENCE_FAILED` | `0` | `audit_stage="PRE_EXECUTION"`, `sync_executed=False` |
| 4 | Initial audit `os.fsync()` failure (`OSError`) | `500` | `AUDIT_PERSISTENCE_FAILED` | `0` | `audit_stage="PRE_EXECUTION"`, `sync_executed=False` |
| 5a | Persisted-entry verification returns `False` | `500` | `AUDIT_PERSISTENCE_FAILED` | `0` | `audit_stage="PRE_EXECUTION"`, `sync_executed=False` |
| 5b | Persisted-entry verification raises `OSError` | `500` | `AUDIT_PERSISTENCE_FAILED` | `0` | `audit_stage="PRE_EXECUTION"`, `sync_executed=False` |
| 6 | Synchronization runner exception (`RuntimeError`) | `500` | `LIVE_SYNC_EXECUTION_FAILED` | `1` | Persisted `REQUESTED` then `FAILED` (`statuses=["FAILED", "REQUESTED"]`) |
| 7 | Final outcome audit write failure (`OSError`) | `500` | `AUDIT_PERSISTENCE_FAILED` | `1` | `audit_stage="POST_EXECUTION"`, `sync_executed=True`, `sync_status="SUCCESS"`, durable `REQUESTED` preserved, **`false_succeeded_present=False`** |
| 8 | Process interruption (`os._exit(99)`) during `run_once` after `REQUESTED` | Exit `99` (`crash`) -> Retry `409` | Retry: `DUPLICATE_REQUEST_CORRELATION_ID` | Crash: `1` / Retry: `0` | Durable `REQUESTED` record readable on disk post-crash; `false_succeeded_after_crash=False`; post-crash retry blocked (`409`, `sync_calls=0`) |
| 9 | Sequential duplicate `X-Request-ID` | `409` | `DUPLICATE_REQUEST_CORRELATION_ID` | `0` delta | Blocked without creating duplicate audit entries |
| 10 | Concurrent identical `X-Request-ID` (`6` threads at `threading.Barrier(6)`) | `1 × 200`, `5 × 409` | `DUPLICATE_REQUEST_CORRELATION_ID` | `1` total | Strictly `1` `REQUESTED` + `1` `SUCCEEDED` persisted |
| 11 | Concurrent different `X-Request-ID`s (`4` threads at `threading.Barrier(4)`) | `4 × 200` | — | `4` delta | All `4` succeeded; all JSONL lines valid (`10` valid entries total in partition) |
| 12 | Internal connector retries (`max_retries=3`, 2 `ConnectionError`s) | `200` | — | `3` attempts | Single run produced strictly `2` entries (`REQUESTED`, `SUCCEEDED`) |

---

## 4. Multi-Worker / Multi-Process Deduplication Results (`PART 1`)

Investigated with **2 independent OS Python worker processes** (`worker_probe.py` and `a4_v_supplemental_probes.py`) sharing identical isolated `AUDIT_DIR` and `MONITORING_DIR` paths and the same `X-Request-ID`:

1. **Sequential / Post-Flush Multi-Process Overlap (`sequential_after_requested_persisted`):**
   - Worker 1 (PID `7828`) acquired `REQUESTED` persistence and entered `run_once` (`1.2s`); Worker 2 (PID `22896`) arrived `0.5s` later.
   - Worker 2's `find_by_request_id()` read Worker 1's flushed `REQUESTED` line and rejected Worker 2 with HTTP `409 DUPLICATE_REQUEST_CORRELATION_ID` (`sync_calls=0`). Total executions: `1`.
2. **Simultaneous Arrival With `0.4s` Pre-Audit Write Delay (`simultaneous_race`):**
   - Worker 1 (PID `10856`) returned `200` (`sync_calls=1`) and Worker 2 (PID `22676`) returned `409` (`sync_calls=0`) because Worker 2 hit `find_by_request_id()` slightly after Worker 1 flushed.
3. **Barrier-Synchronized Cross-Process TOCTOU Window (`toctou_multiworker`):**
   - Both OS processes (`PID 14892` and `PID 19568`) were synchronized at a file barrier immediately *after* `find_by_request_id()` returned `[]` and *before* `_persist_and_confirm_audit_entry()` wrote `REQUESTED` (`api/routers/monitoring.py:1545-1627`).
   - **Observed Result:** **BOTH** Worker 1 (`PID 14892`) and Worker 2 (`PID 19568`) returned HTTP `200 OK`, **both** executed `monitoring_runner.run_once(...)` (`sync_calls=1` in each process), and **4** audit records (`2 × REQUESTED`, `2 × SUCCEEDED`) were appended for the single `X-Request-ID` (`a4v-mw-toctou-01`).
   - **Root Cause (`OBS-A4-V1`):** `_INFLIGHT_SYNC_LOCK` / `_INFLIGHT_SYNC_REQUESTS` ([`api/routers/monitoring.py:1442-1443`](file:///d:/Legislative-bill/api/routers/monitoring.py#L1442-L1443)) and `AuditLogRepository._write_lock` ([`storage/audit_log_repository.py:46`](file:///d:/Legislative-bill/storage/audit_log_repository.py#L46)) are process-local `threading.Lock`s, and JSONL append enforces no cross-process lock or unique `audit_id` constraint.

---

## 5. Redis JWT Blacklist Verification & Synthetic Key Evidence (`PART 2`)

Inspected [`infrastructure/cache/provider.py`](file:///d:/Legislative-bill/infrastructure/cache/provider.py), [`api/auth/provider.py`](file:///d:/Legislative-bill/api/auth/provider.py), [`api/middleware/rate_limiter.py`](file:///d:/Legislative-bill/api/middleware/rate_limiter.py), and [`config/logging_config.py`](file:///d:/Legislative-bill/config/logging_config.py), and executed `verify_a4_independent.py` (`part2_redis_blacklist`):

- **Synthetic Token & Observed Redis Key / Value Example:**
  - Synthetic JWT (`u_blk_1` / `org_blk`): SHA-256 digest `848dc55926ef019c6ff223ab471fa8eb117cde761844ee0aa91681b8dd02dbb3`.
  - Stored Redis Key: `revoked:sha256:848dc55926ef019c6ff223ab471fa8eb117cde761844ee0aa91681b8dd02dbb3` (`len = 79`, prefix `revoked:sha256:` + `64` lowercase hex chars).
  - Stored Redis Value: `"1"`.
  - Raw JWT, header/payload/signature segments, and prefixes absent from all Redis keys, values, and `_revoked_token_digests` (`in_memory_digests_only=True`).
- **Normalization & Digest Consistency:** Both `api/auth/provider.py` (`L45-L49, L141-L178`) and `infrastructure/cache/provider.py` (`L47-L92, L302-L648`) share `normalize_auth_token()` and `compute_token_sha256()`. All 4 formatting variants (`tok`, `Bearer tok`, `"  bearer   tok  "`, `"Bearer Bearer tok"`) hashed to identical digest `848dc559...` and all evaluated `is_token_revoked == True`; distinct tokens produced distinct digests (`distinct_tokens_distinct_digests=True`).
- **Edge-Case Token Matrix:**

| Input Class | `normalize_auth_token` Empty? | Stored Redis Key Prefix / Length | Raw Token in Key? | `is_token_revoked` After Revoke |
|---|---|---|---|---|
| `""` / `"   \t\n "` / `"Bearer   "` | Yes (ignored cleanly) | None stored | No | `False` |
| `"notajwt"` / `"attacker:org:ADMIN"` | No | `revoked:sha256:` (`79` chars) | No | `True` |
| Unicode (`"tok_éñ_🔑"`) | No | `revoked:sha256:` (`79` chars) | No | `True` |
| Unusually long (`100,040`-char JWT) | No | `revoked:sha256:` (`79` chars) | No | `True` |

- **TTL Preservation & Redis Outages:**
  - `ttl_seconds=60`: `ttl_initial=60`, after `+30s`: `ttl_mid=30`, `revoked_mid=True`; after `+65s`: `revoked_after_ttl=False`.
  - Redis `ConnectionError` carrying raw JWT (`Bearer <tok>` + `<tok>`): `is_token_revoked_on_outage=True` (fail closed), `verify_jwt_token()` raised `UnauthorizedError(code="TOKEN_REVOKED")`, `raw_token_in_exc_msg=False`.

---

## 6. Legacy Blacklist Migration Verification (`PART 3`)

Executed `part3_legacy_migration` (`verify_a4_independent.py`) and `clean_mid_migration` (`a4_v_supplemental_probes.py`) against `ProductionCacheProvider.migrate_legacy_blacklist_keys()`:

| Legacy Migration Probe | Observed Outcome | Assessment |
|---|---|---|
| **Expiring legacy key (`1423s` TTL)** | Migrated to `revoked:sha256:<digest>`, raw key deleted, remaining TTL observed `1413s` | **PASS** (TTL preserved) |
| **Bearer-prefixed legacy key (`revoked:Bearer <tok>`)** | Normalized and migrated to `revoked:sha256:<digest>`, `is_token_revoked() == True` | **PASS** |
| **Already-expired legacy key** | Purged before migration (`expired_not_resurrected=True`), never resurrected | **PASS** |
| **Empty malformed key (`revoked:`)** | Removed (`counts.expired += 1`), absent from final snapshot | **PASS** |
| **Repeated migration runs (runs 1 -> 2 -> 3)** | Run 1: `scanned=5, migrated=4, expired=1`; Run 2: `scanned=4, migrated=0, already_hashed=4`; Run 3: identical (`idempotent_after_run1=True`) | **PASS** |
| **Redis `ConnectionError` mid-batch (`SETEX` #5 fails)** | Stopped after migrating `t1` (`migrated=1`), left `t2` & `t3` intact in `revoked:<raw>` (`0` silent reactivations); clean re-run migrated remaining `2` (`already_hashed=1, migrated=2, after_count=3`) | **PASS** |
| **Non-expiring legacy key (`TTL == -1`)** | Converted from `TTL == -1` to `SETEX(..., 86400, "1")` (`non_expiring_ttl_observed=86400`) | **FINDING (`OBS-A4-V3`)** |
| **Falsy `setex` return (`setex -> False`, no exception)** | `migrate_legacy_blacklist_keys()` logged `migrated=1`, deleted `revoked:<raw>`, hashed key absent, **`still_revoked=False`** | **FINDING (`OBS-A4-V2`)** |
| **Non-UTF-8 `bytes` key (`b"revoked:\xff\xfe\x00"`)** | `UnicodeDecodeError` aborted batch (`scanned=0, migrated=0`), skipping valid legacy keys in same scan (read-through still enforces valid tokens) | **FINDING (`OBS-A4-V4`)** |

**Unavoidable Temporary Legacy Exposure Window:** During rolling upgrades or before `migrate_legacy_blacklist_keys()` completes, pre-existing `revoked:<raw_token>` keys remain visible in Redis keyspace until either an authentication check triggers read-through migration (`is_token_revoked`) or the batch migration sweep finishes.

---

## 7. Log Redaction Evidence (`PART 4`)

Captured `352` operational log lines (`DEBUG` through `CRITICAL`) across logout/revocation, `DevelopmentCacheProvider`, `ProductionCacheProvider` `ConnectionError` injection (containing `Bearer <tok>`, `<tok>`, and `redis://user:Sup3rS3cretRedisPwd!@redis:6379/0`), `RateLimitMiddleware` `429` throttling, malformed/forged bearer inputs (`attacker:org_log:ADMIN`, truncated `eyJ...`, `5000`-char bearer, `Basic ...`), and legacy migration failures:

- **Operational Auth/Cache/Middleware/Migration Logs (`352` lines):** **`normal_leaks = []` (`0` leaks)** of full JWTs, `[:10]`/`[-12:]` fragments, `"eyJ"`, `JWT_SECRET_KEY`, `Sup3rS3cretRedisPwd!`, `"attacker:org_log:ADMIN"`, or `"X"*100`.
- **Sample Observed Sanitized Log Records:**
  - `INFO | legislative_intel.infrastructure.cache.provider | Revoked token in Redis blacklist | token_fp=2dd04fd3f4da ttl_s=86400 status=REVOKED`
  - `INFO | legislative_intel.api.auth.provider | Session token revoked | token_fp=2dd04fd3f4da ttl_s=86400 status=REVOKED`
  - `WARNING | legislative_intel.infrastructure.cache.provider | Redis token revoke error | token_fp=4144eeddd4a8 error_type=ConnectionError detail=ERR failed on Bearer [REDACTED_TOKEN] raw=[REDACTED] url=redis://[REDACTED]@redis:6379/0 status=ERROR`
  - `WARNING | legislative_intel.infrastructure.cache.provider | Redis token revocation check error; failing closed | token_fp=4144eeddd4a8 error_type=ConnectionError detail=ERR failed on Bearer [REDACTED_TOKEN] raw=[REDACTED] url=redis://[REDACTED]@redis:6379/0 status=FAIL_CLOSED`
- **Synthetic Generic Exception Handler Probe (`OBS-A4-V5`):** Directly invoking `logger.error("Unhandled API error: %s", exc_probe, exc_info=True)` matching [`api/errors.py:207`](file:///d:/Legislative-bill/api/errors.py#L207) leaked `Bearer eyJhbGciOi...` and `redis://user:Sup3rS3cretRedisPwd!@...` because `RedactingFilter` skips non-`str` `Exception` args, `exc_info` tracebacks, and `redis://user:pass@` URLs.

---

## 8. Independently Re-Executed Regression Suites (`PART 5`)

All suites re-executed unmodified in isolated temporary directories, copied `local_dev.sqlite`, and isolated test Redis (`175 passed, 0 failed, 0 skipped`):

1. **Task 1.20B Security & Identity Suites (`task-304`):**
   ```powershell
   .\.venv\Scripts\python.exe -m pytest tests/test_task_1_20b_a4_audit_and_token_security.py tests/test_task_1_20b_a3_1_env_resolution.py tests/test_task_1_20b_a3_prod_auth_config.py tests/test_task_1_20b_a2_api_security.py tests/test_task_1_20b_a_security_and_identity.py -v
   ```
   - **Result:** **`112 passed, 0 failed, 0 skipped`** (`313.48s`) — `18` A4 + `39` A3.1 + `24` A3 + `13` A2 + `18` A.

2. **Isolated Startup, Security Headers/RateLimit, SaaS Auth, Infrastructure/Cache, Chaos, IDOR, Multitenant, Onboarding & Fail-Closed Scheduler Suites (`task-308`):**
   - Command: `.\.venv\Scripts\python.exe "C:\Users\sanal\.gemini\antigravity\brain\c5bb73da-498b-42ac-ae0b-a458e00838a8\scratch\run_isolated_pytests.py"`
   - **Result:** **`59 passed, 0 failed, 0 skipped`** (`21.93s`) — `test_startup_validation.py` (`5`), `test_security_headers_ratelimit.py` (`4`), `test_saas_auth_lifecycle.py` (`4`), `test_saas_infrastructure_providers.py` (`14`), `test_operational_hardening_chaos.py` (`12`), `test_security_idor.py` (`9`), `test_saas_multitenant_e2e.py` (`1`), `test_saas_onboarding_and_lifecycle.py` (`1`), `test_task_8_23a_redis_fail_closed_scheduler.py` (`9`).

3. **Analytical Firewall Regression Suite (`task-312`):**
   ```powershell
   .\.venv\Scripts\python.exe -m pytest tests/test_analytical_firewall_regression.py -v
   ```
   - **Result:** **`4 passed, 0 failed, 0 skipped`** (`171.78s`).

---

## 9. Before / After Integrity & Zero-Modification Evidence (`PART 6`)

Captured via read-only `capture_integrity.py` and git snapshot comparisons (`INTEGRITY_PARITY: True`, `GIT_STATUS_PARITY: True`, `GIT_DIFF_PARITY: True`):

| Artifact / Dataset / Check | Before Audit (`A4-V`) | After Audit (`A4-V`) | Status |
|---|---|---|---|
| [`docs/production_baseline.json`](file:///d:/Legislative-bill/docs/production_baseline.json) SHA-256 | `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` | `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` | `UNMODIFIED` |
| [`data/local_dev.sqlite`](file:///d:/Legislative-bill/data/local_dev.sqlite) SHA-256 | `bc8f60074b64ca536db7b3db35b1f4d1c87c79bd2ad50edd6bc2dbbec9b08b5f` | `bc8f60074b64ca536db7b3db35b1f4d1c87c79bd2ad50edd6bc2dbbec9b08b5f` | `UNMODIFIED` |
| SQLite `predictions` & State predictions | `4,700` Central / `0` State (`data/state_predictions` absent) | `4,700` Central / `0` State (`data/state_predictions` absent) | `UNMODIFIED` |
| SQLite `analytical_baselines` | `production_baseline_v1` / `1.1.0` / `50ae7603...` / `FROZEN` | Same | `UNMODIFIED` |
| [`storage/monitoring/source_registry_state.json`](file:///d:/Legislative-bill/storage/monitoring/source_registry_state.json) SHA-256 | `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` | `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` | `UNMODIFIED` |
| [`storage/live_knowledge/stats.json`](file:///d:/Legislative-bill/storage/live_knowledge/stats.json) SHA-256 | `913fc2b12669e3461b710d8fdaa29bcd59916551ef91d8d5111d85badde231b5` | `913fc2b12669e3461b710d8fdaa29bcd59916551ef91d8d5111d85badde231b5` | `UNMODIFIED` |
| [`storage/live_knowledge/index.json`](file:///d:/Legislative-bill/storage/live_knowledge/index.json) SHA-256 | `7e6a3876dff8e912292354d8807da7bb43175318c312f785b10453721abe4b04` | `7e6a3876dff8e912292354d8807da7bb43175318c312f785b10453721abe4b04` | `UNMODIFIED` |
| `storage/audit` (`215` files) | `b6e4469b534eca6569e2b972599868f92b41c7b2152147cb5bb2f184feb943d9` | Same | `UNMODIFIED` |
| `storage/watchlists` (`1,019` files) | `0b0b67075578a2d28a06faea924c1fb96d2fc74c371f432fe514715e0db8df3b` | Same | `UNMODIFIED` |
| `storage/users` (`329` files) | `1ee31b0b5ca6621b54beae31ab6779763a03df2680130d98c55396563cddd481` | Same | `UNMODIFIED` |
| `storage/tenants` (`163` files) | `18898718750904855ef2cb2c3ec97d0d46420bc394f7b30442ae14b303273188` | Same | `UNMODIFIED` |
| `storage/monitoring` (`3,766` files) | `4a7d618d3de87908e05431a25b4976bb6fdf9e093ca35aaec188bc84283e5e08` | Same | `UNMODIFIED` |
| `storage/live_knowledge/records` (`113` files) | `f4943e4c8869a6b4aad1d4e939110e820405e9d05fef2db08427f713cce69bc6` (`113/113` `KNOWLEDGE_ONLY`) | Same (`113/113` `KNOWLEDGE_ONLY`) | `UNMODIFIED` |
| `git status --short` & `git diff` SHA-256 (prior to this report) | `9aaadc179872117716d4cafaae11a535171fc61d67232fea6aa74b9f47667a5b` | `9aaadc179872117716d4cafaae11a535171fc61d67232fea6aa74b9f47667a5b` | `ZERO_CODE_DIFF` |

---

## 10. Remaining Findings With Severity & File/Line References

| ID | Severity | File & Lines | Independent Finding & Empirical Evidence |
|---|---|---|---|
| **OBS-A4-V1** | **MEDIUM** | [`api/routers/monitoring.py:1442-1443,1517-1627`](file:///d:/Legislative-bill/api/routers/monitoring.py#L1442-L1627), [`storage/audit_log_repository.py:46-79`](file:///d:/Legislative-bill/storage/audit_log_repository.py#L46-L79) | **Cross-Process Multi-Worker Correlation TOCTOU Window:** `_INFLIGHT_SYNC_LOCK` / `_INFLIGHT_SYNC_REQUESTS` and `AuditLogRepository._write_lock` are process-local `threading.Lock`s. In `toctou_multiworker`, two OS worker PIDs (`14892`, `19568`) entering `find_by_request_id()` before either flushed `REQUESTED` both returned HTTP `200`, both executed `run_once()`, and appended `2 × REQUESTED` + `2 × SUCCEEDED` records for one `X-Request-ID`. Multi-worker deployments require a distributed lock (e.g., Redis `SET NX EX` keyed by `(tenant_id, request_id)`) or database uniqueness constraint on `(tenant_id, request_id, lifecycle_state)`. |
| **OBS-A4-V2** | **LOW** | [`infrastructure/cache/provider.py:594-595,704-705`](file:///d:/Legislative-bill/infrastructure/cache/provider.py#L704-L705) | **Legacy Migration Deletes Raw Key Without Checking `SETEX` Return Truthiness:** Both `is_token_revoked()` read-through and `migrate_legacy_blacklist_keys()` invoke `client.delete(key_str)` immediately after `client.setex(...)` without asserting truthy confirmation. When a test double returned `False` from `setex` without raising, `migrate_legacy_blacklist_keys()` reported `migrated=1` and removed `revoked:<raw_token>`, leaving `still_revoked=False`. |
| **OBS-A4-V3** | **LOW** | [`infrastructure/cache/provider.py:589-594,698-704`](file:///d:/Legislative-bill/infrastructure/cache/provider.py#L698-L704) | **Non-Expiring Legacy Keys (`TTL == -1`) Converted to `86400s` TTL:** Persistent legacy keys (`TTL == -1`) fail `int(raw_ttl) > 0` and are replaced via `SETEX(..., 86400, "1")` rather than `SET(..., "1")`, causing permanent legacy entries to expire after 24 hours (`non_expiring_ttl_observed=86400`). |
| **OBS-A4-V4** | **LOW** | [`infrastructure/cache/provider.py:41,663-721`](file:///d:/Legislative-bill/infrastructure/cache/provider.py#L663-L721) | **Batch Migration Aborts on Non-UTF-8 `bytes` Key & Case-Sensitive Hex Skip:** Encountering `b"revoked:\xff\xfe\x00"` raises `UnicodeDecodeError` in the outer `try...except`, terminating `migrate_legacy_blacklist_keys()` with `scanned=0, migrated=0` before processing valid trailing keys; `_SHA256_HEX_RE` matches lowercase `[0-9a-f]{64}` only. |
| **OBS-A4-V5** | **LOW** | [`config/logging_config.py:98-122`](file:///d:/Legislative-bill/config/logging_config.py#L98-L122), [`api/errors.py:207`](file:///d:/Legislative-bill/api/errors.py#L207) | **`RedactingFilter` Does Not Scrub `Exception` Objects, `exc_info` Tracebacks, or `redis://user:pass@`:** While all 352 operational auth/cache/rate-limiter logs were clean (`0` leaks via `_sanitize_cache_log_value`), `logger.error("Unhandled API error: %s", exc, exc_info=True)` in `api/errors.py:207` lets raw `Bearer eyJ...` and `redis://user:pass@...` inside `Exception` arguments bypass `RedactingFilter`. |

---

**Audit Complete — Zero Code, Config, Test, Baseline, or Production Storage Changes Made. Stopped Pending Review.**
