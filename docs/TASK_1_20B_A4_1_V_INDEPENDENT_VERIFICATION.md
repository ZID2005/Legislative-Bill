# TASK 1.20B-A4.1-V — Independent Multi-Worker Idempotency Verification

**Verification Type:** Read-Only Independent Adversarial Security Audit  
**Target Finding:** `OBS-A4-V1` (MEDIUM — Cross-process check-then-write race in `POST /api/v1/monitoring/sync-live`)  
**Verdict:** **VERIFIED RESOLVED (`OBS-A4-V1` CLOSED)** on local single-host multi-worker OS deployments, with 2 Low-severity operational edge-case observations (`OBS-A4.1-V2`, `OBS-A4.1-V3`) and 1 Informational deployment boundary (`OBS-A4.1-V4`) documented below.

---

## 1. Executive Summary & Evidence Provenance

This audit independently verified the remediation documented in [TASK_1_20B_A4_1_MULTIWORKER_IDEMPOTENCY_HARDENING.md](file:///d:/Legislative-bill/docs/TASK_1_20B_A4_1_MULTIWORKER_IDEMPOTENCY_HARDENING.md) without modifying any application code, configuration, tests, or production storage (verified via git diff SHA-256 `8017bf27cebf8fdc34f248e8dacd7b8c364ad98f9fab3376d8c851e77975669c` and identical pre/post filesystem snapshots).

### Independently Reproduced vs. Implementation-Reported Evidence

| Claim / Control Area | Implementation Report Claim ([TASK_1_20B_A4_1](file:///d:/Legislative-bill/docs/TASK_1_20B_A4_1_MULTIWORKER_IDEMPOTENCY_HARDENING.md)) | Independent Adversarial Verification Performed | Independent Finding / Nuance |
|---|---|---|---|
| Atomic cross-process `O_CREAT \| O_EXCL` claim + OS locking | Claims single winner up to 10 simultaneous workers (`reserve_and_log`, `_get_shared_thread_lock`, `_cross_process_lock`) | Reproduced independently up to **20 simultaneous OS processes** across repeated rounds (`2w x 3`, `5w x 2`, `10w x 2`, `20w x 2` = `84` OS workers) plus thread-level contention across distinct `AuditLogRepository` instances | **Confirmed.** Strictly `1` winner (`200`), `N-1` `409` rejections, `1` sync execution, `[REQUESTED, SUCCEEDED]` lifecycle |
| Concurrent distinct `X-Request-ID` execution | Claims lock release before `run_once` allows concurrent execution | Independently tested `6` barrier-synchronized OS workers with distinct IDs and `0.6s` sync sleep | **Confirmed.** All `6` returned `200`, measured concurrent execution overlap `0.4892s`, `12` valid JSONL entries |
| Crash & recovery semantics | Claims crash safety at reservation, `REQUESTED`, mid-sync, and pre-outcome | Independently tested **all 6** crash points including pre-reservation, 0-byte `O_CREAT \| O_EXCL` marker, and **crash during `reconcile_incomplete_reservation()`** (pre-log and post-log) | **Confirmed for replay prevention;** uncovered `OBS-A4.1-V2` (LOW): post-log crash during reconciliation leaves marker JSON at `REQUESTED` while blocking re-reconciliation |
| Cross-platform locking (`msvcrt.locking` / `fcntl.flock`) | Notes `fcntl.flock` verified by inspection, `msvcrt.locking` tested live | Tested Windows OS lock release on abrupt `os._exit(77)`, lock contention `TimeoutError` (`0.301s`), and audited `fcntl.flock` / errno handling | **Confirmed fail-closed on Windows;** uncovered `OBS-A4.1-V3` (LOW) & `OBS-A4.1-V4` (INFO — local host vs network FS boundary) |
| Legacy audit history compatibility | Notes pre-existing JSONL history check under lock | Seeded JSONL `SUCCEEDED` record without `_reservations` file and challenged with fresh OS worker | **Confirmed.** Returned `409 DUPLICATE_REQUEST_CORRELATION_ID` (`ALREADY_RECORDED`, `0` syncs) |
| Regression & baseline integrity | Reports `186 passed` and baseline unchanged | Re-executed all `186` pytest checks in isolated temporary storage + captured pre/post SHA-256 baseline & `storage/*` manifests | **Confirmed.** `186 passed, 0 failed`; bit-for-bit baseline and `storage/*` parity |

---

## 2. Atomic Reservation Implementation Audit

Inspected [audit_log_repository.py](file:///d:/Legislative-bill/storage/audit_log_repository.py) and [monitoring.py](file:///d:/Legislative-bill/api/routers/monitoring.py):

- **[`_get_shared_thread_lock`](file:///d:/Legislative-bill/storage/audit_log_repository.py#L86-L92)**: Process-wide `_THREAD_LOCKS` registry protected by `_LOCK_REGISTRY_GUARD` returns one shared `threading.RLock` per `(resolved_root_dir, safe_tenant_id)`. Verified with two independent `AuditLogRepository` instances racing across Python threads (`["ACQUIRED", "DuplicateCorrelationError"]`).
- **[`_cross_process_lock`](file:///d:/Legislative-bill/storage/audit_log_repository.py#L209-L237)**: Combines the shared intra-process `RLock` (`_LOCK_DEPTHS` reentrancy tracking so nested `reserve_and_log` -> `find_by_request_id` -> `log` -> `verify_entry_persisted` calls reuse one OS lock handle without self-deadlock on Windows) with an exclusive advisory file lock on `{audit_root}/{tenant_id}/.audit.lock` (`msvcrt.LK_NBLCK` / `fcntl.LOCK_EX | LOCK_NB`).
- **[`reserve_and_log`](file:///d:/Legislative-bill/storage/audit_log_repository.py#L273-L392)**:
  1. Atomically creates `_reservations/{sha256(tenant_id \0 action \0 request_id)}.json` via `os.open(..., os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)`. Competitors receive `FileExistsError` -> [`DuplicateCorrelationError`](file:///d:/Legislative-bill/storage/audit_log_repository.py#L58-L83) -> HTTP `409` ([`monitoring.py`](file:///d:/Legislative-bill/api/routers/monitoring.py#L1515-L1538)).
  2. Writes initial `RESERVED` metadata and calls `os.fsync(fd)`.
  3. Inside `_cross_process_lock`, verifies no prior `REQUESTED`/`SUCCEEDED`/`FAILED` history exists via `find_by_request_id()`, calls `self.log(entry)` (`flush` + `os.fsync`), and verifies readability via `self.verify_entry_persisted(...)`.
  4. On persistence failure, updates reservation state to `AUDIT_PERSISTENCE_FAILED` and propagates the exception -> HTTP `500 AUDIT_PERSISTENCE_FAILED` (`sync_executed=False`).
  5. Atomically updates marker via [`_atomic_write_json_file`](file:///d:/Legislative-bill/storage/audit_log_repository.py#L126-L157) to `REQUESTED` before releasing `_cross_process_lock` and returning to [`trigger_live_sync`](file:///d:/Legislative-bill/api/routers/monitoring.py#L1695-L1944).
- **[`mark_reservation_outcome`](file:///d:/Legislative-bill/storage/audit_log_repository.py#L394-L422)**, **[`inspect_correlation_reservation`](file:///d:/Legislative-bill/storage/audit_log_repository.py#L424-L449)**, and **[`reconcile_incomplete_reservation`](file:///d:/Legislative-bill/storage/audit_log_repository.py#L451-L537)** provide terminal state tracking and explicit auditable recovery.
- Legacy fallback (`_INFLIGHT_SYNC_LOCK` in [monitoring.py](file:///d:/Legislative-bill/api/routers/monitoring.py#L1562-L1681)) executes **only** when an injected test stub lacks `reserve_and_log`; real `AuditLogRepository` instances always take the cross-process path.

---

## 3. Independent Multi-Process Adversarial Race Results

Executed using an independently authored scratch harness spawning fresh FastAPI worker OS subprocesses (`ENV=production`, `AUTH_PROVIDER=production`) released simultaneously behind filesystem `ready`/`go` barriers.

| Batch | Round | `X-Request-ID` | Participating Worker OS PIDs | Winner PID (`200`) | Rejected (`409`) | Competitor States Observed | Sync Invocations | Audit Lifecycle |
|---|---|---|---|---:|---:|---|---:|---|
| 2 Workers | 1 | `adv-race-2w-r1` | `19480`, `20284` | `19480` | `1` (`20284`) | `RESERVED` | `1` (`19480`) | `[REQUESTED, SUCCEEDED]` |
| 2 Workers | 2 | `adv-race-2w-r2` | `2612`, `20180` | `2612` | `1` (`20180`) | `RESERVED` | `1` (`2612`) | `[REQUESTED, SUCCEEDED]` |
| 2 Workers | 3 | `adv-race-2w-r3` | `14940`, `8704` | `14940` | `1` (`8704`) | `RESERVED` | `1` (`14940`) | `[REQUESTED, SUCCEEDED]` |
| 5 Workers | 1 | `adv-race-5w-r1` | `21484`, `2704`, `21640`, `23460`, `20756` | `21640` | `4` | `RESERVED`, `REQUESTED` | `1` (`21640`) | `[REQUESTED, SUCCEEDED]` |
| 5 Workers | 2 | `adv-race-5w-r2` | `22544`, `20992`, `23072`, `11364`, `4620` | `23072` | `4` | `RESERVED` | `1` (`23072`) | `[REQUESTED, SUCCEEDED]` |
| 10 Workers | 1 | `adv-race-10w-r1` | `22608`, `1840`, `20964`, `20276`, `13712`, `7616`, `19244`, `20732`, `12368`, `17720` | `20964` | `9` | `RESERVED` | `1` (`20964`) | `[REQUESTED, SUCCEEDED]` |
| 10 Workers | 2 | `adv-race-10w-r2` | `8332`, `22900`, `20056`, `22612`, `7272`, `2260`, `14008`, `7392`, `18804`, `13852` | `14008` | `9` | `RESERVED` | `1` (`14008`) | `[REQUESTED, SUCCEEDED]` |
| 20 Workers | 1 | `adv-race-20w-r1` | `3224`, `22484`, `22008`, `12796`, `13820`, `11304`, `19656`, `20148`, `9200`, `14484`, `22328`, `5788`, `23320`, `22972`, `6268`, `10796`, `9204`, `20864`, `21456`, `21624` | `21456` | `19` | `RESERVED` | `1` (`21456`) | `[REQUESTED, SUCCEEDED]` |
| 20 Workers | 2 | `adv-race-20w-r2` | `5544`, `10276`, `3608`, `5284`, `23132`, `4340`, `9076`, `20376`, `22980`, `23228`, `23020`, `21904`, `1932`, `11928`, `5108`, `20420`, `14200`, `12128`, `11884`, `22780` | `1932` | `19` | `RESERVED` | `1` (`1932`) | `[REQUESTED, SUCCEEDED]` |

Every losing competitor across all `9` rounds returned HTTP `409` with error code `DUPLICATE_REQUEST_CORRELATION_ID`, `sync_calls == 0`, and zero duplicate `REQUESTED` or `SUCCEEDED` records.

---

## 4. Concurrent Different Request IDs Verification

Tested `6` barrier-synchronized OS worker processes (`PIDs: 22380, 13608, 10520, 1020, 20220, 13292`) submitting `adv-diff-0` through `adv-diff-5` with a simulated `0.6s` synchronization window:

- **HTTP Outcomes:** All `6` workers returned `200 OK` (`sync_calls == 1` each).
- **Concurrency Proof:** `min(end_ts) - max(start_ts)` measured **`0.4892s` of simultaneous overlap** across OS processes (confirming `_cross_process_lock` is held only during reservation/JSONL appends, not across `run_once()`).
- **Audit JSONL Integrity:** All `12` JSONL lines (`6` `REQUESTED` + `6` `SUCCEEDED`) parsed cleanly with zero lost, corrupted, or interleaved entries.

---

## 5. Independent Crash & Recovery Verification (All 6 Interruption Points)

| Interruption Point | Simulated Failure & Crash PID | Retry Worker Result (`PID` / HTTP / Syncs) | Reconciliation & Post-Reconcile Verification |
|---|---|---|---|
| **1. Before reservation** | Worker `13796` exited (`os._exit(81)`) on entering `reserve_and_log` prior to `os.open` | Retry worker `20600` -> `200`, `sync_calls=1` | Clean initial acquisition when no claim existed yet |
| **2. Immediately after atomic reservation (0-byte marker)** | Worker `19552` created 0-byte `O_CREAT \| O_EXCL` marker then `os._exit(82)` | Retry -> `409 DUPLICATE_REQUEST_CORRELATION_ID` (`reservation_state="RESERVED"`, `sync_calls=0`) | `reconcile_incomplete_reservation()` recorded `aud_sync_rec_9396e974d3230afb`; subsequent retry still returned `409` (`RECONCILED_FAILED`, `0` syncs) |
| **3. After `REQUESTED` audit persistence** | Worker `5496` persisted durable `REQUESTED` record then `os._exit(83)` before `run_once` | Retry -> `409` (`reservation_state="REQUESTED"`, `sync_calls=0`) | Pre-execution `REQUESTED` intact; correlation ID remains blocked |
| **4. During synchronization** | Worker `20720` entered `run_once`, logged `sync_started`, then `os._exit(84)` | Retry -> `409` (`reservation_state="REQUESTED"`, `sync_calls=0`) | Partial/crashed execution never repeated under same `X-Request-ID` |
| **5. After sync, before final outcome persistence** | Worker `20384` completed `run_once` then `os._exit(85)` before outcome JSONL append | Retry -> `409`, `sync_calls=0`; JSONL holds `["REQUESTED"]` only | Potentially completed sync never blindly executed again |
| **6a. During reconciliation (pre-log crash)** | Simulated `OSError` before writing `SYNC_RECONCILED_INCOMPLETE` log entry (`adv-crash-rec-prelog`) | Retry during incomplete state -> `409`, `0` syncs | Subsequent `reconcile_incomplete_reservation()` succeeded cleanly (`FAILED`) |
| **6b. During reconciliation (post-log, pre-marker update)** | Simulated `OSError` in `_atomic_write_json_file` after writing `FAILED` JSONL (`adv-crash-rec-postlog`) | Retry -> `409`, `0` syncs; `inspect_correlation_reservation()` -> `has_terminal_outcome=True` | **Observed minor desync (`OBS-A4.1-V2`):** marker stays `"REQUESTED"` and second reconcile call rejects with `ValueError: already has a terminal outcome` |

---

## 6. Cross-Platform Locking & Filesystem Assessment

### Observed Behavior (Windows `nt` Live Execution)
- **OS Lock Release on Crash:** Spawned a child process holding `.audit.lock` via `_cross_process_lock`, forced immediate `os._exit(77)` without closing handles, then launched a surviving OS worker. Kernel handle cleanup released byte `0` lock immediately; surviving worker completed `200 OK` without deadlock.
- **Lock Contention Fail-Closed:** While another OS worker held `.audit.lock` for `2.0s`, calling `_acquire_os_file_lock(..., timeout_seconds=0.3)` deterministically raised `TimeoutError` in `0.301s` (which `monitoring.py` translates to HTTP `500 AUDIT_PERSISTENCE_FAILED`, `sync_executed=False`).
- **Windows File Replacement Retries:** `_atomic_write_json_file()` retries `PermissionError` up to `10` times (`5ms` sleep) over `mkstemp` + `fsync` + `os.replace`, preventing transient AV/indexer/reader clashes.

### Audited Code & POSIX / Filesystem Boundary Assessment
- **POSIX (`fcntl.flock`)**: Code path exists (`fcntl.flock(fd, LOCK_EX | LOCK_NB)` / `LOCK_UN`) and mirrors Windows lock semantics cleanly, **but was not executed natively on Linux** during this Windows-hosted audit.
- **Error Handling & Directory Permissions (`OBS-A4.1-V3`)**: `_acquire_os_file_lock` catches broad `OSError` across all errnos, meaning non-transient unsupported-filesystem/permission errors (`EOPNOTSUPP`, `ENOLCK`, `EACCES`, `EBADF`) spin for `30.0s` before raising `TimeoutError` (failing closed/safe, with latency impact). Directory creation uses default umask (`ensure_dir`) rather than explicit `0o700` on POSIX, while `os.open`/`mkstemp` use `0o600` (enforced on POSIX; governed by NTFS ACLs on Windows).
- **Local vs. Network/Shared Filesystems (`OBS-A4.1-V4`)**: **Safety is guaranteed only on local POSIX/NTFS filesystems (single host / shared local volume with proper atomic `O_EXCL` and advisory lock semantics).** Multi-host deployments using NFSv2, `nolock` NFS/SMB mounts, broken lockd/oplock configurations, or separate per-container ephemeral disks are **not** guaranteed cross-host mutual exclusion by file locks alone and would require shared transactional DB uniqueness or Redis lock backing.

---

## 7. Independent Regression Test Counts (Isolated Storage)

All suites were re-executed after code freeze inside isolated temporary storage (`run_isolated_pytests.py` + `pytest` temp fixtures):

| Suite | Scope | Result |
|---|---|---:|
| [test_task_1_20b_a4_1_multiworker_idempotency.py](file:///d:/Legislative-bill/tests/test_task_1_20b_a4_1_multiworker_idempotency.py) + [test_task_1_20b_a4_audit_and_token_security.py](file:///d:/Legislative-bill/tests/test_task_1_20b_a4_audit_and_token_security.py) | A4.1 OS multi-worker + A4 pre-exec audit & SHA-256 token confidentiality | `29 passed` (`247.99s`) |
| `test_startup_validation`, `test_security_headers_ratelimit`, `test_saas_auth_lifecycle`, `test_saas_infrastructure_providers`, `test_operational_hardening_chaos`, `test_security_idor`, `test_saas_multitenant_e2e`, `test_saas_onboarding_and_lifecycle`, `test_task_8_23a_redis_fail_closed_scheduler` | SaaS, IDOR, infrastructure providers, chaos hardening, fail-closed scheduler | `59 passed` (`66.56s`) |
| `test_task_1_20b_a3_1_env_resolution`, `test_task_1_20b_a3_prod_auth_config`, `test_task_1_20b_a2_api_security`, `test_task_1_20b_a_security_and_identity`, `test_analytical_firewall_regression` | A3.1 env resolution, A3 prod auth, A2 RBAC/audit, A Telangana identity/TLS, analytical firewall | `98 passed` (`556.70s`) |
| **Total Verified** | **All 16 pytest suites** | **`186 passed, 0 failed`** |

Plus independent scratch adversarial probe execution (`verify_a4_1_independent.py`): `15` scenarios / `84+` race subprocesses exited `0`.

---

## 8. Integrity & Read-Only Verification

Pre- and post-verification snapshots via `capture_integrity.py` matched identically:

| Check | Pre-Audit & Post-Audit Verified Value | Status |
|---|---|---|
| `docs/production_baseline.json` SHA-256 | `50ae76039bccf2e4a671cf2ae915889e490b17404db6eb2e49e7965ecd6400b7` | UNCHANGED |
| `data/local_dev.sqlite` SHA-256 & count | `bc8f60074b64ca536db7b3db35b1f4d1c87c79bd2ad50edd6bc2dbbec9b08b5f` (`4,700` Central predictions) | UNCHANGED |
| State stock predictions (`data/state_predictions`) | Directory absent (`0` State stock predictions) | UNCHANGED |
| `storage/live_knowledge/records` | `113 / 113` `KNOWLEDGE_ONLY` (`f4943e4c8869a6b4aad1d4e939110e820405e9d05fef2db08427f713cce69bc6`) | UNCHANGED |
| `storage/monitoring/source_registry_state.json` SHA-256 | `dacd880fe8f6360b0e69d1ec9f1cf29f357e6378ae274bdcba2f6447cf630662` | UNCHANGED |
| `storage/audit` / `watchlists` / `users` / `tenants` / `monitoring` manifests | `215` / `1019` / `329` / `163` / `3766` files; exact SHA-256 manifest match | UNCHANGED |
| Code diff (`audit_log_repository.py`, `monitoring.py`) | SHA-256 `8017bf27cebf8fdc34f248e8dacd7b8c364ad98f9fab3376d8c851e77975669c` pre & post | ZERO MODIFICATIONS |

---

## 9. Remaining Findings & Severity Register

| ID | Severity | Description & Impact |
|---|---|---|
| `OBS-A4-V1` | **CLOSED** (was MEDIUM) | Cross-process `X-Request-ID` TOCTOU race in `POST /api/v1/monitoring/sync-live` is resolved on single-host multi-worker deployments via kernel `O_CREAT \| O_EXCL` reservation + OS file locks + shared thread `RLock`s. |
| `OBS-A4.1-V2` | **LOW** | If a worker crashes during `reconcile_incomplete_reservation()` **after** writing `FAILED` to JSONL and **before** updating `_reservations/<digest>.json`, duplicate retries remain safely blocked (`409`), but the marker file stays `REQUESTED` (`409` error details report `REQUESTED` rather than `RECONCILED_FAILED`) and re-running `reconcile_incomplete_reservation()` raises `ValueError` instead of repairing marker metadata. |
| `OBS-A4.1-V3` | **LOW** | `_acquire_os_file_lock` retries on any `OSError` for `30.0s` instead of distinguishing lock-contention errnos (`EACCES`/`EAGAIN`/`EWOULDBLOCK`) from permanent unsupported-filesystem/permission errors (`ENOLCK`/`EOPNOTSUPP`/`EBADF`); additionally, a lock `TimeoutError` or corrupt JSONL `JSONDecodeError` during `reserve_and_log()` leaves the marker at `RESERVED` rather than `AUDIT_PERSISTENCE_FAILED` (still fails closed with `500` then `409`). |
| `OBS-A4.1-V4` | **INFO** | Cross-process serialization relies on local OS filesystem semantics (`O_CREAT \| O_EXCL` + advisory locking). Multi-host horizontal deployments require shared DB/Redis coordination rather than host-local filesystems; POSIX `fcntl.flock` was verified by inspection only (live run executed on Windows). |
| `OBS-A4-V2`..`V5` | *Out of scope* | Pre-existing observations from `TASK 1.20B-A4-V` left intentionally untouched per task stop conditions. |
