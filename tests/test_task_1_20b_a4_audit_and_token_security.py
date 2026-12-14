"""
tests/test_task_1_20b_a4_audit_and_token_security.py
====================================================
Task 1.20B-A4 — Audit Integrity & Token Security Hardening Test Suite.

Covers:
1. SEC-A2-V3 (Audit Before Privileged Execution):
   - Durable pre-execution REQUESTED audit record exists on disk BEFORE
     monitoring_runner.run_once(...) executes.
   - Pre-execution audit failure (OSError, failed read-after-write verification,
     unconfirmed log return, or unavailable/corrupted repository) returns
     HTTP 500 AUDIT_PERSISTENCE_FAILED with ZERO synchronization calls and
     ZERO monitoring or legislative storage mutations.
   - Synchronization execution failures (unhandled connector exception and
     non-success RunStatus) record durable REQUESTED -> FAILED audit lifecycle.
   - Post-execution final outcome audit persistence failure returns HTTP 500
     AUDIT_PERSISTENCE_FAILED, accurately reports sync_executed=True (never
     claiming sync did not occur), and preserves the durable pre-execution
     REQUESTED record.
   - Duplicate request correlation IDs (sequential replay and concurrent
     in-flight collision) are rejected with HTTP 409 without duplicate attempt
     records or duplicate synchronization executions.
   - Internal connector retries within a single sync run create zero duplicate
     attempt records (strictly 1 REQUESTED + 1 final outcome record).

2. SEC-A2-V5 (JWT Token Confidentiality & SHA-256 Redis Blacklist Keys):
   - Redis blacklist keys use deterministic SHA-256 digests
     (revoked:sha256:<64-hex>) with value "1" — never raw JWTs or prefixes.
   - In-memory revocation stores (DevelopmentCacheProvider & api.auth.provider)
     store only SHA-256 digests, never raw tokens.
   - Identical tokens (including Bearer prefix / whitespace variants) produce
     identical digests; distinct tokens produce distinct digests.
   - Logs and exception messages across cache, auth, logout, and rate-limiter
     paths contain zero raw JWTs, Bearer tokens, JWT prefixes/suffixes, signing
     secrets, or Redis credentials.
   - Token expiration and Redis TTL semantics are preserved accurately.
   - Legacy raw-token Redis keys (revoked:<raw_jwt>) remain enforced during
     rolling migration and are opportunistically or proactively migrated to
     revoked:sha256:<digest> while preserving remaining TTLs and emitting zero
     raw tokens in logs.
   - Redis connection outages fail closed (never creating an auth or revocation
     bypass) and recover cleanly once Redis connectivity returns.

All tests execute strictly in isolated tmp_path directories and an isolated
in-memory test Redis implementation — zero production storage or baseline files
are touched.
"""

from __future__ import annotations

import fnmatch
import hashlib
import json
import logging
import threading
import time
from pathlib import Path
from typing import Any, Callable, Optional

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.auth.provider import (
    _revoked_token_digests,
    clear_revoked_tokens_for_testing,
    create_session_token,
    is_token_revoked,
    reset_auth_provider_for_testing,
    revoke_token,
    verify_jwt_token,
)
from api.dependencies import (
    get_audit_log_repository,
    get_monitoring_runner,
    get_tenant_repository,
    get_user_repository,
)
from api.errors import UnauthorizedError
from api.middleware.rate_limiter import _global_rate_limiter
from config.settings import settings
from infrastructure.cache.provider import (
    REVOKED_TOKEN_KEY_PREFIX,
    DevelopmentCacheProvider,
    ProductionCacheProvider,
    build_revoked_token_key,
    compute_token_fingerprint,
    compute_token_sha256,
    get_cache_provider,
    normalize_auth_token,
    reset_cache_provider,
)
from schemas.audit_log import (
    AUDIT_LIFECYCLE_FAILED,
    AUDIT_LIFECYCLE_REQUESTED,
    AUDIT_LIFECYCLE_SUCCEEDED,
    AuditLogEntry,
)
from schemas.user import User, hash_password
from services.monitoring.monitoring_runner import MonitoringRunner
from services.monitoring.source_registry import MonitoringSourceRegistry
from services.monitoring.update_processor import UpdateProcessor
from storage.audit_log_repository import AuditLogRepository
from storage.live_knowledge_repository import LiveKnowledgeRepository
from storage.monitoring_repository import MonitoringRepository
from storage.tenant_repository import TenantRepository
from storage.user_repository import UserRepository

TEST_SECRET = "a4_unit_test_hmac_secret_key_min_32_bytes_strong!"
TEST_ISSUER = "legis_saas_auth_engine"
TEST_AUDIENCE = "seance-a4-api"


# ---------------------------------------------------------------------------
# Isolated Test Redis Implementation & Harness Helpers
# ---------------------------------------------------------------------------


class _InMemoryTestRedis:
    """
    Deterministic, thread-safe in-memory Redis server double supporting TTLs,
    clock advancement, wire-command inspection, and failure injection.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._data: dict[str, tuple[str, Optional[float]]] = {}
        self._now_offset: float = 0.0
        self.commands: list[tuple[str, tuple[Any, ...]]] = []
        self.fail_with: Optional[Exception] = None

    def _now(self) -> float:
        return time.time() + self._now_offset

    def advance_time(self, seconds: float) -> None:
        with self._lock:
            self._now_offset += seconds

    def _check_fail(self, cmd: str, *args: Any) -> None:
        self.commands.append((cmd, args))
        if self.fail_with is not None:
            raise self.fail_with

    def _purge_if_expired(self, key: str) -> bool:
        entry = self._data.get(key)
        if entry is None:
            return False
        _, exp = entry
        if exp is not None and exp <= self._now():
            del self._data[key]
            return False
        return True

    def ping(self) -> bool:
        with self._lock:
            self._check_fail("PING")
            return True

    def get(self, key: str) -> Optional[str]:
        with self._lock:
            self._check_fail("GET", key)
            if not self._purge_if_expired(key):
                return None
            return self._data[key][0]

    def set(
        self,
        key: str,
        value: str,
        nx: bool = False,
        ex: Optional[int] = None,
    ) -> bool:
        with self._lock:
            self._check_fail("SET", key, value, nx, ex)
            if nx and self._purge_if_expired(key):
                return False
            exp = (self._now() + int(ex)) if ex is not None else None
            self._data[key] = (str(value), exp)
            return True

    def setex(self, key: str, ttl_seconds: int, value: str) -> bool:
        with self._lock:
            self._check_fail("SETEX", key, int(ttl_seconds), str(value))
            self._data[key] = (str(value), self._now() + int(ttl_seconds))
            return True

    def delete(self, *keys: str) -> int:
        with self._lock:
            self._check_fail("DEL", *keys)
            removed = 0
            for k in keys:
                if k in self._data:
                    del self._data[k]
                    removed += 1
            return removed

    def exists(self, key: str) -> int:
        with self._lock:
            self._check_fail("EXISTS", key)
            return 1 if self._purge_if_expired(key) else 0

    def ttl(self, key: str) -> int:
        with self._lock:
            self._check_fail("TTL", key)
            if not self._purge_if_expired(key):
                return -2
            _, exp = self._data[key]
            if exp is None:
                return -1
            return max(1, int(round(exp - self._now())))

    def keys(self, pattern: str = "*") -> list[str]:
        with self._lock:
            self._check_fail("KEYS", pattern)
            for k in list(self._data.keys()):
                self._purge_if_expired(k)
            return sorted(k for k in self._data if fnmatch.fnmatch(k, pattern))

    def scan_iter(self, match: str = "*", count: int = 100):
        matched = self.keys(match)
        for item in matched:
            yield item

    def raw_snapshot(self) -> dict[str, str]:
        with self._lock:
            for k in list(self._data.keys()):
                self._purge_if_expired(k)
            return {k: v for k, (v, _) in self._data.items()}


def _dir_digest(root: Path) -> str:
    if not root.exists():
        return "MISSING"
    files = sorted(p for p in root.rglob("*") if p.is_file())
    h = hashlib.sha256()
    for f in files:
        rel = f.relative_to(root).as_posix()
        fsha = hashlib.sha256(f.read_bytes()).hexdigest()
        h.update(f"{rel}:{fsha}\n".encode("utf-8"))
    return h.hexdigest()


class _AuditSyncHarness:
    """Isolated monitoring + audit environment for Task 1.20B-A4 lifecycle tests."""

    def __init__(
        self,
        tmp_path: Path,
        *,
        max_retries: int = 0,
        on_source_execute: Optional[Callable[[], list[Any]]] = None,
    ) -> None:
        self.tmp_path = tmp_path
        self.mon_dir = tmp_path / "monitoring"
        self.live_dir = tmp_path / "live_knowledge"
        self.audit_dir = tmp_path / "audit"
        self.reg_path = self.mon_dir / "source_registry_state.json"

        self.mon_repo = MonitoringRepository(monitoring_root=self.mon_dir)
        self.live_repo = LiveKnowledgeRepository(storage_dir=self.live_dir)
        self.registry = MonitoringSourceRegistry(state_path=self.reg_path)
        self.audit_repo = AuditLogRepository(root_dir=self.audit_dir)
        self.processor = UpdateProcessor(
            monitoring_repo=self.mon_repo,
            live_knowledge_repo=self.live_repo,
        )
        self.registry.save_state()

        self.sync_invocations = 0
        self._custom_cb = on_source_execute

        def _primary_source() -> list[Any]:
            self.sync_invocations += 1
            if self._custom_cb is not None:
                return self._custom_cb()
            return []

        def _noop_source() -> list[Any]:
            return []

        self.runner = MonitoringRunner(
            source_registry=self.registry,
            monitoring_repo=self.mon_repo,
            update_processor=self.processor,
            max_retries=max_retries,
            source_overrides={
                "central_lok_sabha": _primary_source,
                "central_rajya_sabha": _noop_source,
                "central_prs": _noop_source,
                "state_andhra_pradesh": _noop_source,
                "state_karnataka": _noop_source,
                "state_kerala": _noop_source,
                "state_telangana": _noop_source,
            },
        )

    def storage_snapshot(self) -> dict[str, Any]:
        runs = sorted((self.mon_dir / "monitoring_runs").glob("run_*.json"))
        live_records = (
            sorted((self.live_dir / "records").glob("*.json"))
            if (self.live_dir / "records").exists()
            else []
        )
        return {
            "sync_invocations": self.sync_invocations,
            "reg_sha256": hashlib.sha256(self.reg_path.read_bytes()).hexdigest(),
            "run_count": len(runs),
            "live_record_count": len(live_records),
            "mon_digest": _dir_digest(self.mon_dir),
            "live_digest": _dir_digest(self.live_dir),
        }


def _configure_prod_jwt_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "ENV", "production")
    monkeypatch.setattr(settings, "AUTH_PROVIDER", "production")
    monkeypatch.setattr(settings, "JWT_SECRET_KEY", TEST_SECRET)
    monkeypatch.setattr(settings, "JWT_ALGORITHM", "HS256")
    monkeypatch.setattr(settings, "JWT_ISSUER", TEST_ISSUER)
    monkeypatch.setattr(settings, "JWT_AUDIENCE", TEST_AUDIENCE)
    reset_auth_provider_for_testing(None)


def _mint_admin_token(user_id: str = "u_admin_a4", tenant_id: str = "org_a4") -> str:
    return create_session_token(
        user_id=user_id,
        tenant_id=tenant_id,
        role="ADMIN",
        secret_key=TEST_SECRET,
        issuer=TEST_ISSUER,
        audience=TEST_AUDIENCE,
    )


@pytest.fixture(autouse=True)
def _clean_auth_and_cache_singletons():
    previous_cache = get_cache_provider()
    clear_revoked_tokens_for_testing()
    reset_auth_provider_for_testing(None)
    _global_rate_limiter.reset_for_testing()
    try:
        yield
    finally:
        clear_revoked_tokens_for_testing()
        reset_auth_provider_for_testing(None)
        reset_cache_provider(previous_cache)
        _global_rate_limiter.reset_for_testing()


# ===========================================================================
# PART 1 — SEC-A2-V3: Audit Before Privileged Execution
# ===========================================================================


def test_audit_record_exists_on_disk_before_synchronization_starts(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    Prove directly inside the source callback that the pre-execution REQUESTED
    audit entry is already flushed and readable on disk BEFORE synchronization runs.
    """
    _configure_prod_jwt_env(monkeypatch)
    reset_cache_provider(DevelopmentCacheProvider())

    observed_during_sync: list[list[dict[str, Any]]] = []
    audit_dir = tmp_path / "audit"

    def _inspect_audit_mid_sync() -> list[Any]:
        jsonl_files = sorted((audit_dir / "org_order").glob("audit_*.jsonl"))
        assert len(jsonl_files) == 1, "Pre-execution audit JSONL file missing when sync started!"
        lines = [
            json.loads(line)
            for line in jsonl_files[0].read_text(encoding="utf-8").splitlines()
            if line.strip()
        ]
        observed_during_sync.append(lines)
        return []

    harness = _AuditSyncHarness(tmp_path, on_source_execute=_inspect_audit_mid_sync)
    app = create_app()
    app.dependency_overrides[get_monitoring_runner] = lambda: harness.runner
    app.dependency_overrides[get_audit_log_repository] = lambda: harness.audit_repo

    try:
        client = TestClient(app)
        token = _mint_admin_token("u_order_admin", "org_order")
        resp = client.post(
            "/api/v1/monitoring/sync-live",
            headers={
                "Authorization": f"Bearer {token}",
                "X-Request-ID": "corr-pre-exec-proof-01",
            },
        )
        assert resp.status_code == 200
        run_id = resp.json()["run_id"]

        # 1. Mid-execution observation: strictly 1 REQUESTED entry already on disk
        assert len(observed_during_sync) == 1
        mid_records = observed_during_sync[0]
        assert len(mid_records) == 1
        assert mid_records[0]["status"] == AUDIT_LIFECYCLE_REQUESTED
        assert mid_records[0]["details"]["lifecycle_state"] == AUDIT_LIFECYCLE_REQUESTED
        assert mid_records[0]["request_id"] == "corr-pre-exec-proof-01"
        assert mid_records[0]["user_id"] == "u_order_admin"
        assert mid_records[0]["tenant_id"] == "org_order"

        # 2. Post-execution observation: REQUESTED followed by SUCCEEDED
        entries = harness.audit_repo.list_entries(tenant_id="org_order", limit=10)
        assert len(entries) == 2
        outcome_entry, requested_entry = entries[0], entries[1]
        assert requested_entry.audit_id == mid_records[0]["audit_id"]
        assert requested_entry.status == AUDIT_LIFECYCLE_REQUESTED
        assert outcome_entry.status == AUDIT_LIFECYCLE_SUCCEEDED
        assert outcome_entry.resource_id == run_id
        assert outcome_entry.details["initial_audit_id"] == requested_entry.audit_id
        assert outcome_entry.details["lifecycle_state"] == AUDIT_LIFECYCLE_SUCCEEDED
        assert requested_entry.timestamp <= outcome_entry.timestamp
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize("failure_mode", ["os_error", "verify_false", "unconfirmed_return"])
def test_initial_audit_failure_results_in_zero_synchronization_calls(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
    failure_mode: str,
) -> None:
    """
    Verify any failure to persist or confirm the mandatory pre-execution audit
    record returns HTTP 500 AUDIT_PERSISTENCE_FAILED and invokes 0 sync runs.
    """
    _configure_prod_jwt_env(monkeypatch)
    reset_cache_provider(DevelopmentCacheProvider())
    harness = _AuditSyncHarness(tmp_path)

    class _PreExecFailRepo:
        def find_by_request_id(self, tenant_id: str, request_id: str, action: Optional[str] = None):
            return []

        def log(self, entry: AuditLogEntry):
            if failure_mode == "os_error":
                raise OSError("Simulated pre-execution disk write failure")
            if failure_mode == "unconfirmed_return":
                return None
            return entry

        def verify_entry_persisted(self, tenant_id: str, audit_id: str, date_str: Optional[str] = None) -> bool:
            return failure_mode != "verify_false"

    app = create_app()
    app.dependency_overrides[get_monitoring_runner] = lambda: harness.runner
    app.dependency_overrides[get_audit_log_repository] = lambda: _PreExecFailRepo()

    try:
        client = TestClient(app)
        token = _mint_admin_token("u_fail_pre", "org_fail_pre")
        before = harness.storage_snapshot()

        with caplog.at_level(logging.ERROR):
            resp = client.post(
                "/api/v1/monitoring/sync-live",
                headers={
                    "Authorization": f"Bearer {token}",
                    "X-Request-ID": f"corr-pre-fail-{failure_mode}",
                },
            )

        assert resp.status_code == 500
        err = resp.json()["error"]
        assert err["code"] == "AUDIT_PERSISTENCE_FAILED"
        assert err["details"]["audit_stage"] == "PRE_EXECUTION"
        assert err["details"]["sync_executed"] is False

        after = harness.storage_snapshot()
        assert after == before
        assert harness.sync_invocations == 0
        assert any("Mandatory audit log persistence failed" in r.message for r in caplog.records)
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize("unavail_kind", ["none_repo", "missing_log_method", "corrupted_audit_file"])
def test_audit_repository_unavailable_blocks_synchronization(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    unavail_kind: str,
) -> None:
    """
    Verify unavailable or corrupted audit repository fails closed with HTTP 500
    AUDIT_PERSISTENCE_FAILED before synchronization can execute.
    """
    _configure_prod_jwt_env(monkeypatch)
    reset_cache_provider(DevelopmentCacheProvider())
    harness = _AuditSyncHarness(tmp_path)

    if unavail_kind == "none_repo":
        injected_repo: Any = None
    elif unavail_kind == "missing_log_method":
        injected_repo = object()
    else:
        corrupted_dir = tmp_path / "corrupted_audit"
        (corrupted_dir / "org_unavail").mkdir(parents=True, exist_ok=True)
        (corrupted_dir / "org_unavail" / "audit_2026-12-02.jsonl").write_text(
            "{corrupted_non_json_line\n", encoding="utf-8"
        )
        injected_repo = AuditLogRepository(root_dir=corrupted_dir)

    app = create_app()
    app.dependency_overrides[get_monitoring_runner] = lambda: harness.runner
    app.dependency_overrides[get_audit_log_repository] = lambda: injected_repo

    try:
        client = TestClient(app)
        token = _mint_admin_token("u_unavail", "org_unavail")
        before = harness.storage_snapshot()

        resp = client.post(
            "/api/v1/monitoring/sync-live",
            headers={
                "Authorization": f"Bearer {token}",
                "X-Request-ID": f"corr-unavail-{unavail_kind}",
            },
        )
        assert resp.status_code == 500
        err = resp.json()["error"]
        assert err["code"] == "AUDIT_PERSISTENCE_FAILED"
        assert err["details"]["sync_executed"] is False
        assert harness.storage_snapshot() == before
        assert harness.sync_invocations == 0
    finally:
        app.dependency_overrides.clear()


def test_synchronization_execution_failures_recorded_with_requested_then_failed_lifecycle(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    Verify both unhandled runner exceptions and failed RunStatus outcomes
    produce durable REQUESTED -> FAILED audit lifecycle records.
    """
    _configure_prod_jwt_env(monkeypatch)
    reset_cache_provider(DevelopmentCacheProvider())

    harness = _AuditSyncHarness(tmp_path)
    app = create_app()
    app.dependency_overrides[get_monitoring_runner] = lambda: harness.runner
    app.dependency_overrides[get_audit_log_repository] = lambda: harness.audit_repo

    try:
        client = TestClient(app)
        token = _mint_admin_token("u_sync_err", "org_sync_err")

        # Case A: Unhandled exception inside monitoring_runner.run_once(...)
        with monkeypatch.context() as mp:
            def _boom(*args: Any, **kwargs: Any):
                raise RuntimeError("Simulated upstream connector crash")

            mp.setattr(harness.runner, "run_once", _boom)
            r_exc = client.post(
                "/api/v1/monitoring/sync-live",
                headers={
                    "Authorization": f"Bearer {token}",
                    "X-Request-ID": "corr-exec-crash-01",
                },
            )
        assert r_exc.status_code == 500
        err_body = r_exc.json()["error"]
        assert err_body["code"] == "LIVE_SYNC_EXECUTION_FAILED"
        assert err_body["details"]["audit_lifecycle"] == AUDIT_LIFECYCLE_FAILED

        crash_entries = harness.audit_repo.find_by_request_id(
            tenant_id="org_sync_err",
            request_id="corr-exec-crash-01",
            action="MONITORING_SYNC_LIVE",
        )
        assert len(crash_entries) == 2
        crash_out, crash_req = crash_entries[0], crash_entries[1]
        assert crash_req.status == AUDIT_LIFECYCLE_REQUESTED
        assert crash_out.status == AUDIT_LIFECYCLE_FAILED
        assert crash_out.details["initial_audit_id"] == crash_req.audit_id
        assert crash_out.details["failure_category"] == "CONNECTOR_EXECUTION_ERROR"
        assert crash_out.details["error_type"] == "RuntimeError"

        # Case B: Runner completes cleanly with RunStatus == FAILED
        with monkeypatch.context() as mp:
            mp.setattr(
                harness.runner,
                "run_once",
                lambda **kw: {
                    "run_id": "run_all_failed_01",
                    "status": "FAILED",
                    "trigger": "live_sync_api",
                    "sources_checked": 7,
                    "sources_succeeded": 0,
                    "sources_failed": 7,
                    "new_bills": 0,
                    "changed_bills": 0,
                },
            )
            r_failed_run = client.post(
                "/api/v1/monitoring/sync-live",
                headers={
                    "Authorization": f"Bearer {token}",
                    "X-Request-ID": "corr-exec-runfailed-02",
                },
            )
        assert r_failed_run.status_code == 200
        run_entries = harness.audit_repo.find_by_request_id(
            tenant_id="org_sync_err",
            request_id="corr-exec-runfailed-02",
            action="MONITORING_SYNC_LIVE",
        )
        assert len(run_entries) == 2
        run_out, run_req = run_entries[0], run_entries[1]
        assert run_req.status == AUDIT_LIFECYCLE_REQUESTED
        assert run_out.status == AUDIT_LIFECYCLE_FAILED
        assert run_out.details["lifecycle_state"] == AUDIT_LIFECYCLE_FAILED
        assert run_out.details["result_category"] == "SYNC_FAILED"
    finally:
        app.dependency_overrides.clear()


def test_final_outcome_audit_failure_surfaces_accurately_and_preserves_requested_record(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """
    Verify post-execution audit failure:
    1. Returns HTTP 500 AUDIT_PERSISTENCE_FAILED (never 200 OK).
    2. Explicitly records sync_executed=True and run_id (never claiming sync did not occur).
    3. Preserves the durable pre-execution REQUESTED record on disk.
    4. Also surfaces compound failure when both run_once and final FAILED audit write fail.
    """
    _configure_prod_jwt_env(monkeypatch)
    reset_cache_provider(DevelopmentCacheProvider())
    harness = _AuditSyncHarness(tmp_path)

    class _FailOnOutcomeAuditRepo:
        def __init__(self, delegate: AuditLogRepository) -> None:
            self._delegate = delegate

        def find_by_request_id(self, tenant_id: str, request_id: str, action: Optional[str] = None):
            return self._delegate.find_by_request_id(tenant_id, request_id, action=action)

        def log(self, entry: AuditLogEntry) -> AuditLogEntry:
            if entry.status != AUDIT_LIFECYCLE_REQUESTED:
                raise OSError("Simulated post-execution audit storage outage")
            return self._delegate.log(entry)

        def verify_entry_persisted(self, tenant_id: str, audit_id: str, date_str: Optional[str] = None) -> bool:
            return self._delegate.verify_entry_persisted(tenant_id, audit_id, date_str)

    app = create_app()
    app.dependency_overrides[get_monitoring_runner] = lambda: harness.runner
    app.dependency_overrides[get_audit_log_repository] = lambda: _FailOnOutcomeAuditRepo(harness.audit_repo)

    try:
        client = TestClient(app)
        token = _mint_admin_token("u_post_fail", "org_post_fail")

        # Sub-case A: Sync succeeded, final SUCCEEDED audit persistence failed
        with caplog.at_level(logging.ERROR):
            r_post = client.post(
                "/api/v1/monitoring/sync-live",
                headers={
                    "Authorization": f"Bearer {token}",
                    "X-Request-ID": "corr-post-audit-fail-01",
                },
            )
        assert r_post.status_code == 500
        err = r_post.json()["error"]
        assert err["code"] == "AUDIT_PERSISTENCE_FAILED"
        assert err["details"]["audit_stage"] == "POST_EXECUTION"
        assert err["details"]["sync_executed"] is True
        assert err["details"]["run_id"]
        assert "not executed" not in err["message"].lower()
        assert "executed" in err["message"].lower()
        assert harness.sync_invocations == 1

        # Durable pre-execution REQUESTED record remains intact on disk
        persisted = harness.audit_repo.find_by_request_id(
            tenant_id="org_post_fail",
            request_id="corr-post-audit-fail-01",
            action="MONITORING_SYNC_LIVE",
        )
        assert len(persisted) == 1
        assert persisted[0].status == AUDIT_LIFECYCLE_REQUESTED
        assert persisted[0].audit_id == err["details"]["initial_audit_id"]

        # Sub-case B: Sync raised exception AND final FAILED audit persistence ALSO failed
        with monkeypatch.context() as mp:
            def _crash(**kw: Any):
                raise RuntimeError("Connector failure before outcome audit outage")

            mp.setattr(harness.runner, "run_once", _crash)
            r_both = client.post(
                "/api/v1/monitoring/sync-live",
                headers={
                    "Authorization": f"Bearer {token}",
                    "X-Request-ID": "corr-post-audit-fail-02",
                },
            )
        assert r_both.status_code == 500
        err_both = r_both.json()["error"]
        assert err_both["code"] == "AUDIT_PERSISTENCE_FAILED"
        assert err_both["details"]["audit_stage"] == "POST_EXECUTION_ERROR"
        assert err_both["details"]["sync_executed"] is True
        assert err_both["details"]["sync_succeeded"] is False

        persisted_both = harness.audit_repo.find_by_request_id(
            tenant_id="org_post_fail",
            request_id="corr-post-audit-fail-02",
            action="MONITORING_SYNC_LIVE",
        )
        assert len(persisted_both) == 1
        assert persisted_both[0].status == AUDIT_LIFECYCLE_REQUESTED
    finally:
        app.dependency_overrides.clear()


def test_correlation_id_deduplication_sequential_and_concurrent(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    Verify duplicate X-Request-ID correlation IDs (both sequential replay and
    concurrent in-flight requests) are rejected with 409 without creating
    duplicate attempt records or running duplicate synchronizations.
    """
    _configure_prod_jwt_env(monkeypatch)
    reset_cache_provider(DevelopmentCacheProvider())

    entered_sync = threading.Event()
    release_sync = threading.Event()
    block_mode = {"enabled": False}

    def _controlled_source() -> list[Any]:
        if block_mode["enabled"]:
            entered_sync.set()
            release_sync.wait(timeout=5.0)
        return []

    harness = _AuditSyncHarness(tmp_path, on_source_execute=_controlled_source)
    app = create_app()
    app.dependency_overrides[get_monitoring_runner] = lambda: harness.runner
    app.dependency_overrides[get_audit_log_repository] = lambda: harness.audit_repo

    try:
        client = TestClient(app)
        token = _mint_admin_token("u_dedup", "org_dedup")

        # 1. Initial request succeeds
        r1 = client.post(
            "/api/v1/monitoring/sync-live",
            headers={"Authorization": f"Bearer {token}", "X-Request-ID": "corr-dup-seq-01"},
        )
        assert r1.status_code == 200
        assert harness.sync_invocations == 1

        # 2. Sequential replay with identical X-Request-ID -> 409, zero new syncs or audit records
        r2 = client.post(
            "/api/v1/monitoring/sync-live",
            headers={"Authorization": f"Bearer {token}", "X-Request-ID": "corr-dup-seq-01"},
        )
        assert r2.status_code == 409
        assert r2.json()["error"]["code"] == "DUPLICATE_REQUEST_CORRELATION_ID"
        assert r2.json()["error"]["details"]["sync_executed"] is False
        assert harness.sync_invocations == 1

        seq_entries = harness.audit_repo.find_by_request_id(
            tenant_id="org_dedup",
            request_id="corr-dup-seq-01",
            action="MONITORING_SYNC_LIVE",
        )
        assert len(seq_entries) == 2
        assert [e.status for e in seq_entries] == [
            AUDIT_LIFECYCLE_SUCCEEDED,
            AUDIT_LIFECYCLE_REQUESTED,
        ]

        # 3. Concurrent in-flight duplicate X-Request-ID -> second caller receives 409 immediately
        block_mode["enabled"] = True
        first_result: dict[str, Any] = {}

        def _run_first() -> None:
            with TestClient(app) as c1:
                first_result["resp"] = c1.post(
                    "/api/v1/monitoring/sync-live",
                    headers={
                        "Authorization": f"Bearer {token}",
                        "X-Request-ID": "corr-dup-inflight-02",
                    },
                )

        worker = threading.Thread(target=_run_first)
        worker.start()
        assert entered_sync.wait(timeout=5.0)

        r_concurrent = client.post(
            "/api/v1/monitoring/sync-live",
            headers={
                "Authorization": f"Bearer {token}",
                "X-Request-ID": "corr-dup-inflight-02",
            },
        )
        assert r_concurrent.status_code == 409
        assert r_concurrent.json()["error"]["code"] == "DUPLICATE_REQUEST_CORRELATION_ID"

        release_sync.set()
        worker.join(timeout=5.0)
        assert first_result["resp"].status_code == 200
        assert harness.sync_invocations == 2  # only r1 + first_result executed

        inflight_entries = harness.audit_repo.find_by_request_id(
            tenant_id="org_dedup",
            request_id="corr-dup-inflight-02",
            action="MONITORING_SYNC_LIVE",
        )
        assert len(inflight_entries) == 2
        assert sum(1 for e in inflight_entries if e.status == AUDIT_LIFECYCLE_REQUESTED) == 1
    finally:
        release_sync.set()
        app.dependency_overrides.clear()


def test_internal_connector_retries_create_zero_duplicate_attempt_records(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    Verify internal source retries inside MonitoringRunner produce strictly
    one REQUESTED attempt record and one SUCCEEDED outcome record.
    """
    _configure_prod_jwt_env(monkeypatch)
    reset_cache_provider(DevelopmentCacheProvider())

    attempts = {"count": 0}

    def _flaky_connector() -> list[Any]:
        attempts["count"] += 1
        if attempts["count"] < 3:
            raise ConnectionError(f"Transient upstream failure #{attempts['count']}")
        return []

    harness = _AuditSyncHarness(tmp_path, max_retries=3, on_source_execute=_flaky_connector)
    app = create_app()
    app.dependency_overrides[get_monitoring_runner] = lambda: harness.runner
    app.dependency_overrides[get_audit_log_repository] = lambda: harness.audit_repo

    try:
        client = TestClient(app)
        token = _mint_admin_token("u_retry_a4", "org_retry_a4")
        resp = client.post(
            "/api/v1/monitoring/sync-live",
            headers={"Authorization": f"Bearer {token}", "X-Request-ID": "corr-internal-retry-03"},
        )
        assert resp.status_code == 200
        assert harness.sync_invocations == 3

        entries = harness.audit_repo.list_entries(tenant_id="org_retry_a4", limit=20)
        assert len(entries) == 2
        assert [e.status for e in entries] == [
            AUDIT_LIFECYCLE_SUCCEEDED,
            AUDIT_LIFECYCLE_REQUESTED,
        ]
    finally:
        app.dependency_overrides.clear()


# ===========================================================================
# PART 2 — SEC-A2-V5: JWT Confidentiality & SHA-256 Redis Blacklist Keys
# ===========================================================================


def test_redis_and_memory_blacklists_store_only_sha256_digests_never_raw_tokens(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    Verify Redis keys, Redis values, wire commands, and in-memory caches contain
    only full SHA-256 digests — never raw JWTs, Bearer strings, or prefixes.
    """
    _configure_prod_jwt_env(monkeypatch)
    test_redis = _InMemoryTestRedis()
    prod_cache = ProductionCacheProvider(redis_client=test_redis)
    reset_cache_provider(prod_cache)

    tok_a = _mint_admin_token("alice", "org_sec")
    tok_b = _mint_admin_token("bob", "org_sec")
    expected_digest_a = hashlib.sha256(tok_a.encode("utf-8")).hexdigest()
    expected_key_a = f"revoked:sha256:{expected_digest_a}"

    revoke_token(f"Bearer {tok_a}", ttl_seconds=3600)
    assert is_token_revoked(tok_a) is True
    assert is_token_revoked(f"Bearer {tok_a}") is True
    assert is_token_revoked(tok_b) is False

    # Inspect raw Redis storage
    snap = test_redis.raw_snapshot()
    assert snap == {expected_key_a: "1"}
    for key, val in snap.items():
        assert tok_a not in key and tok_a not in val
        assert tok_a[:10] not in key and tok_a[-10:] not in key
        assert "eyJ" not in key and "eyJ" not in val
        assert "bearer" not in key.lower() and "bearer" not in val.lower()

    # Inspect wire commands issued during revoke_token
    setex_cmds = [args for cmd, args in test_redis.commands if cmd == "SETEX"]
    assert setex_cmds == [(expected_key_a, 3600, "1")]

    # Inspect in-memory revocation table in api.auth.provider
    assert list(_revoked_token_digests.keys()) == [expected_digest_a]
    assert all(len(k) == 64 and "eyJ" not in k for k in _revoked_token_digests)

    # Inspect DevelopmentCacheProvider in-memory revocation table
    dev_cache = DevelopmentCacheProvider()
    dev_cache.revoke_token(f"Bearer {tok_b}", ttl_seconds=1800)
    expected_digest_b = hashlib.sha256(tok_b.encode("utf-8")).hexdigest()
    assert list(dev_cache._revoked_tokens.keys()) == [expected_digest_b]
    assert dev_cache.is_token_revoked(tok_b) is True


def test_token_digest_determinism_and_collision_separation() -> None:
    """Verify identical tokens map to identical digests and distinct tokens map to distinct keys."""
    t1 = _mint_admin_token("user_one", "org_1")
    t2 = _mint_admin_token("user_two", "org_1")
    h1, p1, s1 = t1.split(".")
    mutated_char = "A" if s1[-1] != "A" else "B"
    t1_mutated = f"{h1}.{p1}.{s1[:-1]}{mutated_char}"

    assert normalize_auth_token(t1) == t1
    assert normalize_auth_token(f"Bearer {t1}") == t1
    assert normalize_auth_token(f"   bearer   {t1}  ") == t1

    d1 = compute_token_sha256(t1)
    assert len(d1) == 64
    assert compute_token_sha256(f"Bearer {t1}") == d1
    assert build_revoked_token_key(t1) == build_revoked_token_key(f"Bearer {t1}")

    d2 = compute_token_sha256(t2)
    d_mut = compute_token_sha256(t1_mutated)
    assert len({d1, d2, d_mut}) == 3
    assert len({build_revoked_token_key(t1), build_revoked_token_key(t2), build_revoked_token_key(t1_mutated)}) == 3


def test_logs_and_exceptions_never_expose_jwt_bearer_or_secrets(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """
    Verify across DEBUG..CRITICAL logs and raised exceptions that no raw JWT,
    Bearer token, JWT prefix/suffix, signing secret, or Redis password appears.
    """
    _configure_prod_jwt_env(monkeypatch)
    redis_password = "R3d1s_S3cr3t_Password_99!"
    test_redis = _InMemoryTestRedis()
    prod_cache = ProductionCacheProvider(redis_client=test_redis, password=redis_password)
    reset_cache_provider(prod_cache)

    iso_audit = AuditLogRepository(root_dir=tmp_path / "audit")
    iso_users = UserRepository(root_dir=tmp_path / "users")
    iso_tenants = TenantRepository(root_dir=tmp_path / "tenants")
    iso_users.create(
        User(
            user_id="sec_admin",
            tenant_id="org_log_sec",
            email="sec_admin@org.example",
            display_name="Sec Admin",
            role="ADMIN",
            password_hash=hash_password("ValidPass#2026!"),
        )
    )

    app = create_app()
    app.dependency_overrides[get_audit_log_repository] = lambda: iso_audit
    app.dependency_overrides[get_user_repository] = lambda: iso_users
    app.dependency_overrides[get_tenant_repository] = lambda: iso_tenants

    try:
        client = TestClient(app)
        with caplog.at_level(logging.DEBUG):
            # 1. Login + /me + Logout
            r_login = client.post(
                "/api/v1/auth/login",
                json={
                    "email": "sec_admin@org.example",
                    "password": "ValidPass#2026!",
                    "tenant_id": "org_log_sec",
                },
            )
            assert r_login.status_code == 200
            jwt_tok = r_login.json()["token"]

            assert client.get(
                "/api/v1/auth/me",
                headers={"Authorization": f"Bearer {jwt_tok}"},
            ).status_code == 200

            # 2. Rate-limiter 429 warning path with Bearer token (without X-Tenant-ID)
            with monkeypatch.context() as mp:
                mp.setattr(settings, "RATE_LIMIT_ENABLED", True)
                mp.setattr(settings, "RATE_LIMIT_DEFAULT_RPM", 1)
                _global_rate_limiter.reset_for_testing()
                client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {jwt_tok}"})
                r_429 = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {jwt_tok}"})
                assert r_429.status_code == 429

            _global_rate_limiter.reset_for_testing()

            # 3. Logout revokes token in Redis + memory
            r_logout = client.post(
                "/api/v1/auth/logout",
                headers={"Authorization": f"Bearer {jwt_tok}"},
            )
            assert r_logout.status_code == 200

            # 4. Also exercise DevelopmentCacheProvider & Redis exception containing sensitive material
            dev_cache = DevelopmentCacheProvider()
            dev_cache.revoke_token(f"Bearer {jwt_tok}")

            second_jwt = _mint_admin_token("u_err_probe", "org_log_sec")
            test_redis.fail_with = ConnectionError(
                f"ERR command failed for Bearer {second_jwt} on redis://:{redis_password}@redis.internal:6379/0"
            )
            prod_cache.revoke_token(second_jwt)
            assert prod_cache.is_token_revoked(second_jwt) is True
            hc = prod_cache.health_check()
            assert redis_password not in json.dumps(hc)
            test_redis.fail_with = None

        # Verify zero sensitive substrings in any captured log record or formatted message
        formatter = logging.Formatter("%(levelname)s %(name)s %(message)s")
        forbidden_substrings = (
            jwt_tok,
            second_jwt,
            jwt_tok[:10],
            jwt_tok[:16],
            jwt_tok[-12:],
            second_jwt[:10],
            second_jwt[-12:],
            "eyJhbGci",
            TEST_SECRET,
            redis_password,
        )
        for rec in caplog.records:
            rendered = formatter.format(rec)
            for secret_piece in forbidden_substrings:
                assert secret_piece not in rendered, (
                    f"Sensitive token/secret fragment leaked in log record: {rendered!r}"
                )
    finally:
        app.dependency_overrides.clear()


def test_token_expiration_and_redis_ttl_behavior_preserved(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify Redis TTL expiration, in-memory TTL expiration, and JWT exp checks."""
    _configure_prod_jwt_env(monkeypatch)
    test_redis = _InMemoryTestRedis()
    prod_cache = ProductionCacheProvider(redis_client=test_redis)
    reset_cache_provider(prod_cache)

    tok = _mint_admin_token("u_ttl", "org_ttl")
    hashed_key = build_revoked_token_key(tok)

    # 1. Revoke with 120s TTL in Redis
    prod_cache.revoke_token(tok, ttl_seconds=120)
    assert test_redis.ttl(hashed_key) == 120
    assert prod_cache.is_token_revoked(tok) is True

    # 2. Advance 50s -> still revoked with ~70s remaining
    test_redis.advance_time(50)
    assert 69 <= test_redis.ttl(hashed_key) <= 71
    assert prod_cache.is_token_revoked(tok) is True

    # 3. Advance past 121s -> Redis TTL expires automatically
    test_redis.advance_time(75)
    assert test_redis.exists(hashed_key) == 0
    assert prod_cache.is_token_revoked(tok) is False

    # 4. Expired JWT (exp < now) is still rejected with TOKEN_EXPIRED
    expired_jwt = create_session_token(
        user_id="u_exp",
        tenant_id="org_ttl",
        role="ADMIN",
        expires_in_seconds=-30,
        secret_key=TEST_SECRET,
        issuer=TEST_ISSUER,
        audience=TEST_AUDIENCE,
    )
    with pytest.raises(UnauthorizedError) as exc_info:
        verify_jwt_token(expired_jwt)
    assert exc_info.value.code == "TOKEN_EXPIRED"


def test_legacy_raw_token_blacklist_compatibility_and_migration(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """
    Verify pre-A4 legacy ``revoked:<raw_jwt>`` keys remain enforced during
    migration and are scrubbed to ``revoked:sha256:<digest>`` preserving TTLs
    with zero raw token leakage in logs.
    """
    _configure_prod_jwt_env(monkeypatch)
    test_redis = _InMemoryTestRedis()
    prod_cache = ProductionCacheProvider(redis_client=test_redis)
    reset_cache_provider(prod_cache)

    legacy_tok_1 = _mint_admin_token("u_leg_1", "org_leg")
    legacy_tok_2 = _mint_admin_token("u_leg_2", "org_leg")
    modern_tok_3 = _mint_admin_token("u_mod_3", "org_leg")

    # Seed pre-A4 raw keys directly in Redis + 1 modern hashed key
    test_redis.setex(f"revoked:{legacy_tok_1}", 1800, "1")
    test_redis.setex(f"revoked:{legacy_tok_2}", 900, "1")
    prod_cache.revoke_token(modern_tok_3, ttl_seconds=600)

    harness = _AuditSyncHarness(tmp_path)
    app = create_app()
    app.dependency_overrides[get_monitoring_runner] = lambda: harness.runner
    app.dependency_overrides[get_audit_log_repository] = lambda: harness.audit_repo

    try:
        client = TestClient(app)
        with caplog.at_level(logging.DEBUG):
            # 1. Read-through check on legacy_tok_1 -> must reject 401 TOKEN_REVOKED (never invalidated!)
            r_leg_1 = client.post(
                "/api/v1/monitoring/sync-live",
                headers={"Authorization": f"Bearer {legacy_tok_1}"},
            )
            assert r_leg_1.status_code == 401
            assert r_leg_1.json()["error"]["code"] == "TOKEN_REVOKED"
            assert harness.sync_invocations == 0

            # Opportunistic migration scrubbed legacy_tok_1 raw key -> hashed key with preserved TTL
            assert test_redis.exists(f"revoked:{legacy_tok_1}") == 0
            hashed_1 = build_revoked_token_key(legacy_tok_1)
            assert test_redis.exists(hashed_1) == 1
            assert 1795 <= test_redis.ttl(hashed_1) <= 1800

            # 2. Proactive batch migration scrubs remaining legacy_tok_2 while preserving TTL
            summary = prod_cache.migrate_legacy_blacklist_keys()
            assert summary == {
                "scanned": 3,
                "migrated": 1,
                "already_hashed": 2,
                "expired": 0,
            }

        # Confirm zero raw tokens remain in Redis keys or values
        snap = test_redis.raw_snapshot()
        assert len(snap) == 3
        for k, v in snap.items():
            assert k.startswith(REVOKED_TOKEN_KEY_PREFIX)
            assert len(k) == len(REVOKED_TOKEN_KEY_PREFIX) + 64
            assert v == "1"
            assert "eyJ" not in k

        hashed_2 = build_revoked_token_key(legacy_tok_2)
        assert 895 <= test_redis.ttl(hashed_2) <= 900
        assert is_token_revoked(legacy_tok_2) is True

        # Confirm zero raw token fragments in logs during migration
        for rec in caplog.records:
            msg = rec.getMessage()
            assert legacy_tok_1[:10] not in msg
            assert legacy_tok_2[:10] not in msg
            assert "eyJ" not in msg
    finally:
        app.dependency_overrides.clear()


def test_redis_outages_fail_closed_without_authentication_bypass(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    Verify that when Redis is configured and suffers a connection outage:
    1. Tokens revoked on another node cannot bypass revocation (401).
    2. Configured Redis unavailability fails closed with 401 (0 sync calls).
    3. Unrevoked valid tokens succeed again once Redis recovers, while revoked
       tokens stay blocked.
    """
    _configure_prod_jwt_env(monkeypatch)
    test_redis = _InMemoryTestRedis()
    prod_cache = ProductionCacheProvider(redis_client=test_redis)
    reset_cache_provider(prod_cache)

    harness = _AuditSyncHarness(tmp_path)
    app = create_app()
    app.dependency_overrides[get_monitoring_runner] = lambda: harness.runner
    app.dependency_overrides[get_audit_log_repository] = lambda: harness.audit_repo

    try:
        client = TestClient(app)
        cross_node_revoked_tok = _mint_admin_token("u_rev_cluster", "org_outage")
        active_admin_tok = _mint_admin_token("u_active_cluster", "org_outage")

        # Simulate token revoked on Replica A (written to Redis, absent from local Replica B memory)
        prod_cache.revoke_token(cross_node_revoked_tok, ttl_seconds=3600)
        clear_revoked_tokens_for_testing()

        # Inject Redis connection outage
        test_redis.fail_with = ConnectionError("Redis cluster unreachable")

        r_revoked_during_outage = client.post(
            "/api/v1/monitoring/sync-live",
            headers={"Authorization": f"Bearer {cross_node_revoked_tok}"},
        )
        assert r_revoked_during_outage.status_code == 401
        assert harness.sync_invocations == 0

        r_active_during_outage = client.post(
            "/api/v1/monitoring/sync-live",
            headers={"Authorization": f"Bearer {active_admin_tok}"},
        )
        assert r_active_during_outage.status_code == 401
        assert harness.sync_invocations == 0

        # Also verify unreachable REDIS_URL without injected client fails closed
        unreachable_cache = ProductionCacheProvider(redis_url="redis://:bad@127.0.0.1:63799/0")
        assert unreachable_cache.is_configured is True
        assert unreachable_cache.is_token_revoked(active_admin_tok) is True

        # Recover Redis -> active token succeeds (200), revoked token still rejected (401)
        test_redis.fail_with = None
        r_revoked_after = client.post(
            "/api/v1/monitoring/sync-live",
            headers={"Authorization": f"Bearer {cross_node_revoked_tok}"},
        )
        assert r_revoked_after.status_code == 401
        assert harness.sync_invocations == 0

        r_active_after = client.post(
            "/api/v1/monitoring/sync-live",
            headers={
                "Authorization": f"Bearer {active_admin_tok}",
                "X-Request-ID": "corr-after-redis-recovery-01",
            },
        )
        assert r_active_after.status_code == 200
        assert harness.sync_invocations == 1
    finally:
        app.dependency_overrides.clear()


def test_static_scan_no_raw_token_prefix_logging_or_raw_redis_keys() -> None:
    """Ensure raw token prefix slicing and raw Redis revocation keys remain absent across source dirs."""
    repo_root = Path(__file__).resolve().parent.parent
    source_dirs = ("api", "infrastructure", "services", "config", "storage", "schemas", "utils")
    forbidden_patterns = (
        "clean[:10]",
        'f"revoked:{clean}"',
        "f'revoked:{clean}'",
        'auth.split(" ", 1)[1][:16]',
    )
    for dname in source_dirs:
        for py_file in sorted((repo_root / dname).rglob("*.py")):
            text = py_file.read_text(encoding="utf-8")
            for pat in forbidden_patterns:
                assert pat not in text, f"Forbidden token pattern {pat!r} found in {py_file}"
