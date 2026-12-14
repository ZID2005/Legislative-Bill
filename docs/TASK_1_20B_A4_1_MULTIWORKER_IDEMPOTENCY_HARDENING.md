# TASK 1.20B-A4.1 — Atomic Multi-Worker Audit & Sync Deduplication Hardening

**Task:** Resolve independent finding `OBS-A4-V1` (MEDIUM) — eliminate the cross-process check-then-write TOCTOU race in `POST /api/v1/monitoring/sync-live` so a given `(tenant_id, action, X-Request-ID)` correlation key can trigger at most one privileged synchronization execution across threads and OS worker processes.

---

## 1. Root Cause & Exact Race Sequence (`OBS-A4-V1`)

Prior to Task 1.20B-A4.1, correlation deduplication in [monitoring.py](file:///d:/Legislative-bill/api/routers/monitoring.py) depended on process-local memory and non-atomic sequencing:

1. `_INFLIGHT_SYNC_LOCK` (`threading.Lock`) and `_INFLIGHT_SYNC_REQUESTS` (`set[tuple[str, str]]`) existed strictly within a single Python interpreter's heap (`api/routers/monitoring.py`). Separate OS worker processes (e.g., multi-worker `uvicorn`/`gunicorn` or independent OS processes) had separate memory spaces and never saw each other's in-flight set.
2. `AuditLogRepository._write_lock` was an instance-level `threading.Lock()` created inside `AuditLogRepository.__init__()`. Because `resolve_privileged_audit_repo()` in [dependencies.py](file:///d:/Legislative-bill/api/dependencies.py) could construct per-request `AuditLogRepository` instances, separate instances did not even reliably share the same in-process lock.
3. Between `find_by_request_id()` and `log()` (`_persist_and_confirm_audit_entry()`), no cross-process lock or atomic claim held the `(tenant_id, action, request_id)` key. Under concurrent OS workers, Worker A and Worker B could both observe `find_by_request_id() == []`, both proceed to write `REQUESTED` audit records, and both execute `monitoring_runner.run_once(...)`.

---

## 2. Atomic Cross-Process Reservation Architecture

To preserve zero new external infrastructure dependencies while closing the race across threads and OS processes on the same filesystem host, atomic correlation reservation and cross-process serialization were implemented in [audit_log_repository.py](file:///d:/Legislative-bill/storage/audit_log_repository.py) and integrated into [monitoring.py](file:///d:/Legislative-bill/api/routers/monitoring.py):

### 2.1 Shared Thread Reentrant Locks + OS Advisory File Locks

- [`_get_shared_thread_lock`](file:///d:/Legislative-bill/storage/audit_log_repository.py#L86-L92) maintains process-wide shared `threading.RLock` instances keyed by `(resolved_root_dir, safe_tenant_id)` rather than per-instance locks, protecting concurrent calls even across newly constructed `AuditLogRepository` instances.
- [`AuditLogRepository._cross_process_lock`](file:///d:/Legislative-bill/storage/audit_log_repository.py#L209-L237) acquires both the shared intra-process `RLock` (tracking reentrancy via `_LOCK_DEPTHS`) and an exclusive non-blocking retry loop OS file lock on `{audit_root}/{tenant_id}/.audit.lock`:
  - Windows (`os.name == "nt"`): `msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)` / `LK_UNLCK` (verified live across OS processes).
  - POSIX: `fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)` / `LOCK_UN` (implemented by inspection; live multi-process run executed on Windows).
- `log()`, `verify_entry_persisted()`, `find_by_request_id()`, `list_entries()`, `reserve_and_log()`, and `reconcile_incomplete_reservation()` execute JSONL I/O under `_cross_process_lock(tenant_id)`.
- Importantly, `_cross_process_lock` is released immediately after pre-execution `REQUESTED` persistence completes; `monitoring_runner.run_once(...)` runs outside the audit lock so distinct `X-Request-ID` requests execute concurrently.

### 2.2 Kernel-Atomic `O_CREAT | O_EXCL` Claim + Fail-Closed Pre-Execution Audit

Implemented in [`AuditLogRepository.reserve_and_log`](file:///d:/Legislative-bill/storage/audit_log_repository.py#L273-L392) and called via [`_reserve_and_persist_requested_audit`](file:///d:/Legislative-bill/api/routers/monitoring.py#L1491-L1560):

1. Compute deterministic SHA-256 marker path `_reservations/{sha256(tenant_id \0 action \0 request_id)}.json` under the tenant audit directory.
2. Execute `os.open(res_path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)`. Only a single thread or OS process can create this file; all losing competitors receive `FileExistsError` -> [`DuplicateCorrelationError`](file:///d:/Legislative-bill/storage/audit_log_repository.py#L58-L83) -> HTTP `409 DUPLICATE_REQUEST_CORRELATION_ID` with `"sync_executed": false`.
3. Write initial metadata (`reservation_state: "RESERVED"`, `audit_id`, `pid`, `reserved_at`) and call `os.fsync(fd)` before closing.
4. Under `_cross_process_lock(tenant_id)`:
   - Re-check `find_by_request_id(...)` for any pre-existing `REQUESTED`/`SUCCEEDED`/`FAILED` history (protecting legacy/pre-upgrade logs lacking a `_reservations` file); if found, update marker state to `ALREADY_RECORDED` and raise `DuplicateCorrelationError`.
   - Call `self.log(entry)` (appends JSONL + `flush()` + `os.fsync()`) and `self.verify_entry_persisted(...)`.
   - If persistence or verification raises or fails, update marker via [`_atomic_write_json_file`](file:///d:/Legislative-bill/storage/audit_log_repository.py#L126-L157) to `AUDIT_PERSISTENCE_FAILED` (`reservation_state`) without releasing the file claim, and propagate the error -> HTTP `500 AUDIT_PERSISTENCE_FAILED` (`"sync_executed": false`).
5. Update reservation marker atomically (`mkstemp` + `fsync` + `os.replace`) to `RESERVATION_STATE_REQUESTED`.
6. Execute `monitoring_runner.run_once(...)`.
7. Persist final `SUCCEEDED` or `FAILED` audit entry, verify durability, and invoke [`_mark_reservation_outcome_if_supported`](file:///d:/Legislative-bill/api/routers/monitoring.py#L1468-L1488) -> [`mark_reservation_outcome`](file:///d:/Legislative-bill/storage/audit_log_repository.py#L394-L422) to update marker state to `SUCCEEDED` or `FAILED`.

Minimal unit-test audit stubs that do not implement `reserve_and_log` retain compatibility via the fallback branch in [`_reserve_and_persist_requested_audit`](file:///d:/Legislative-bill/api/routers/monitoring.py#L1562-L1664).

---

## 3. Crash & Recovery Semantics and Reconciliation Policy

Reservations are never deleted or silently unlocked on worker exit, failure, or crash:

| Failure / Interruption Scenario | Durable State Left on Disk | Behavior When Same `X-Request-ID` Retried | Recovery / Reconciliation Action |
|---|---|---|---|
| Crash immediately after `O_CREAT \| O_EXCL` before `REQUESTED` JSONL write | Reservation marker exists (`RESERVED`); OS kernel releases `.audit.lock` handle on process exit | Rejected with HTTP `409 DUPLICATE_REQUEST_CORRELATION_ID` (`reservation_state="RESERVED"`, `sync_executed=false`) | Inspect via `inspect_correlation_reservation()`; close via `reconcile_incomplete_reservation()` -> writes `FAILED` (`SYNC_RECONCILED_INCOMPLETE`), sets state `RECONCILED_FAILED`; operator issues a new `X-Request-ID` if retry is desired |
| Crash after durable `REQUESTED` write before `run_once` starts | Marker `REQUESTED` + JSONL `REQUESTED` | Rejected HTTP `409` (`reservation_state="REQUESTED"`, `sync_executed=false`) | Explicit `reconcile_incomplete_reservation()` links `initial_audit_id` to terminal `FAILED`; correlation ID remains permanently consumed (`409` if retried) |
| Crash during `run_once` execution | Marker `REQUESTED` + JSONL `REQUESTED`; zero false `SUCCEEDED` records | Rejected HTTP `409` (`sync_executed=false`); never re-executes partial sync | Operator investigates and explicitly reconciles; recovery run requires a distinct `X-Request-ID` |
| Crash after `run_once` before final outcome write | Marker `REQUESTED` + JSONL `REQUESTED` | Rejected HTTP `409` (`sync_executed=false`); never re-executes already-completed sync | Explicit reconciliation closes lifecycle as incomplete/interrupted without replay |
| Second worker arrives while first worker is actively running | Marker `RESERVED` or `REQUESTED` | Rejected HTTP `409 DUPLICATE_REQUEST_CORRELATION_ID` (`sync_executed=false`) | First worker finishes normally (`200`, `REQUESTED` -> `SUCCEEDED`) |
| Pre-execution `log()`, `fsync()`, or `verify_entry_persisted()` fails | Marker `AUDIT_PERSISTENCE_FAILED` (no false `REQUESTED`/`SUCCEEDED`) | Calling request receives HTTP `500 AUDIT_PERSISTENCE_FAILED` (`sync_executed=false`) | Caller retries with a fresh `X-Request-ID` once audit storage recovers |

---

## 4. Independent Real Multi-Process Test Evidence

All multi-process tests are codified in [test_task_1_20b_a4_1_multiworker_idempotency.py](file:///d:/Legislative-bill/tests/test_task_1_20b_a4_1_multiworker_idempotency.py), spawning genuine OS subprocesses (`subprocess.Popen`) synchronized via a startup ready/go filesystem barrier with production configuration and isolated temporary directories.

### 4.1 Observed Multi-Process Execution & Telemetry (`11 passed` pytest cases + captured PID telemetry)

| Scenario | Test / Telemetry Scope | Real OS PIDs Observed | HTTP Outcomes | Sync Executions | Audit Lifecycle |
|---|---|---|---|---|---|
| 1. Two workers, identical `X-Request-ID` | `test_identical_request_id_simultaneous_os_workers_single_execution[2]` & telemetry probe `race_2w` | `2676`, `4904` | PID `2676` -> `200`; PID `4904` -> `409 DUPLICATE_REQUEST_CORRELATION_ID` (`RESERVED`) | `1` total (`2676`) | `[REQUESTED, SUCCEEDED]` |
| 2. Five workers, identical `X-Request-ID` | `test_identical_request_id_simultaneous_os_workers_single_execution[5]` & telemetry probe `race_5w` | `9740`, `21144`, `16316`, `21284`, `20992` | PID `9740` -> `200`; 4 competitors -> `409` (`RESERVED`) | `1` total (`9740`) | `[REQUESTED, SUCCEEDED]` |
| 3. Ten workers, identical `X-Request-ID` | `test_identical_request_id_simultaneous_os_workers_single_execution[10]` & telemetry probe `race_10w` | `18136`, `18804`, `13732`, `10756`, `7616`, `19640`, `3744`, `18576`, `10660`, `18672` | PID `18136` -> `200`; 9 competitors -> `409` (`7` saw `RESERVED`, `2` saw `REQUESTED`) | `1` total (`18136`) | `[REQUESTED, SUCCEEDED]` |
| 4. Different `X-Request-ID`s concurrently | `test_different_request_ids_execute_concurrently_across_os_workers` & `concurrent_distinct` | `7436`, `688`, `4620` | All 3 -> `200`; measured execution window overlap `0.4383s` (`0.5s` sleep) | `3` total (`1` each) | `3` independent `[REQUESTED, SUCCEEDED]` lifecycles |
| 5. Worker crash immediately after reservation | `test_crash_after_reservation_blocks_retry_and_supports_explicit_reconciliation` | `10388` (`os._exit(91)`), retry `11556`, post-reconcile retry `17480` | `11556` -> `409` (`RESERVED`); `17480` -> `409` (`RECONCILED_FAILED`) | `0` total | `FAILED` reconciliation `aud_sync_rec_3245f27801999a2c` |
| 6. Worker crash after `REQUESTED` persistence | `test_crash_after_requested_blocks_retry_and_preserves_durable_requested` | Crash (`exit 92`) + separate retry OS worker | Retry -> `409` (`REQUESTED`); explicit reconcile closes incomplete record | `0` total | `[REQUESTED]` -> `[REQUESTED, FAILED]` |
| 7. Worker crash during sync & pre-outcome (+ live in-flight challenge) | `test_crash_during_execution_and_before_outcome_blocks_retry_while_inflight_also_rejects` | Mid-sync crash (`exit 93`), pre-outcome crash (`exit 94`), fresh recovery worker, 2-worker live in-flight race | Crashed retries -> `409` (`sync_calls=0`); fresh `X-Request-ID` -> `200`; in-flight challenger -> `409` (`RESERVED`/`REQUESTED`) | At most `1` per ID; `0` false `SUCCEEDED` | Durable `REQUESTED` retained on crash; `[REQUESTED, SUCCEEDED]` on holder |
| 8. Second worker retries after crash | Covered in Scenarios 5, 6, 7 | Separate OS worker processes after parent crash | Retries with crashed ID -> `409` (`sync_executed=false`); fresh `X-Request-ID` -> `200` | Never replays crashed ID | Clean separation of attempts |
| 9. Audit persistence fails during reservation | `test_audit_persistence_failure_during_reservation_never_executes_sync` (`fail_audit_log`, `fail_audit_verify`, `fail_reservation_unwritable`) | Dedicated failing OS worker per mode | All 3 -> `500 AUDIT_PERSISTENCE_FAILED` (`sync_executed=false`) | `0` across all 3 modes | No false `REQUESTED`/`SUCCEEDED` |
| 10. Multi-worker race under write contention | `test_multiworker_race_under_heavy_write_contention` (8 sync OS workers + 2 OS noise writers emitting `40` JSONL records each) | 10 simultaneous OS processes | `1x200` + `3x409` for duplicate ID; `4x200` for unique IDs | `5` total (`1` dup + `4` uniq) | All `90` JSONL records parsed with zero torn lines |

---

## 5. Regression & Analytical Integrity Verification

All post-edit test suites passed without failures:

| Suite Command / Scope | Result |
|---|---|
| `pytest tests/test_task_1_20b_a4_1_multiworker_idempotency.py tests/test_task_1_20b_a4_audit_and_token_security.py -v` | `29 passed in 224.92s` (`11` A4.1 OS multi-process + `18` A4 audit/token tests) |
| `pytest tests/test_task_1_20b_a3_1_env_resolution.py tests/test_task_1_20b_a3_prod_auth_config.py tests/test_task_1_20b_a2_api_security.py tests/test_task_1_20b_a_security_and_identity.py tests/test_analytical_firewall_regression.py -v` | `98 passed in 478.63s` |
| Isolated SaaS/IDOR/Operational/Scheduler suites (`startup_validation`, `security_headers_ratelimit`, `saas_auth_lifecycle`, `saas_infrastructure_providers`, `operational_hardening_chaos`, `security_idor`, `saas_multitenant_e2e`, `saas_onboarding_and_lifecycle`, `task_8_23a_redis_fail_closed_scheduler`) | `59 passed in 20.88s` |
| **Total Verified** | **`186 passed, 0 failed`** |

Pre- vs. post-implementation baseline and production storage integrity check matched bit-for-bit:

- `docs/production_baseline.json` SHA-256: `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` (unchanged)
- `data/local_dev.sqlite` SHA-256: `bc8f60074b64ca536db7b3db35b1f4d1c87c79bd2ad50edd6bc2dbbec9b08b5f` (`total_predictions = 4700`, unchanged)
- `data/state_predictions` exists: `false` (0 State predictions, unchanged)
- `storage/monitoring/source_registry_state.json` SHA-256: `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` (unchanged)
- `storage/live_knowledge/records`: `113 / 113` `KNOWLEDGE_ONLY` (`f4943e4c8869a6b4aad1d4e939110e820405e9d05fef2db08427f713cce69bc6`, unchanged)
- `storage/audit` (`215` files), `storage/watchlists` (`1019` files), `storage/users` (`329` files), `storage/tenants` (`163` files), `storage/monitoring` (`3766` files): all SHA-256 manifests identical before and after Task 1.20B-A4.1.

---

## 6. Remaining Scope & Environmental Boundaries

1. **Shared Host / Shared POSIX-NTFS Storage Boundary:** `os.open(..., os.O_CREAT | os.O_EXCL)` and OS file locks (`msvcrt.locking` / `fcntl.flock`) provide strong atomic multi-worker serialization across OS processes running on a shared filesystem. Horizontal multi-host deployments with isolated per-container ephemeral disks require either shared POSIX-compliant storage for `AUDIT_DIR` or backing correlation reservations by a shared transactional database/Redis store.
2. **Platform Verification Scope:** Live multi-process execution was verified on Windows (`nt`, `msvcrt.locking`); the `fcntl.flock` POSIX branch mirrors identical lock semantics and was verified structurally by inspection rather than executed on Linux.
3. **Out-of-Scope Findings Preserved Untouched:** Prior observations `OBS-A4-V2` through `OBS-A4-V5`, `SEC-A2-V4`, Telangana identity reconciliation, Task 1.20B-B items, and frontend code were left untouched per task scope.
