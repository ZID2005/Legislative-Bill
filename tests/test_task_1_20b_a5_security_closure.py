"""
tests/test_task_1_20b_a5_security_closure.py
=============================================
Task 1.20B-A5 — Focused regression tests for final security closure fixes:
- OBS-A4.1-V2: Idempotent reconciliation recovery after mid-reconcile interruption
- OBS-A4.1-V3: Non-contention OS lock fast-fail & AUDIT_PERSISTENCE_FAILED marker accuracy
- OBS-A4-V2 / V3 / V4: Redis legacy blacklist truthiness, TTL=-1 preservation, malformed bytes isolation
- OBS-A4-V5: RedactingFilter & error handler Exception/exc_info/Redis-URL redaction
- SEC-A2-V4: Non-live pin on POST /api/v1/monitoring/check + compatibility matrix
"""

from __future__ import annotations

import errno
import json
import logging
from pathlib import Path
import time
from typing import Any, Optional

from fastapi.testclient import TestClient
import pytest

from api.app import create_app
from api.auth.provider import create_session_token, reset_auth_provider_for_testing
from api.dependencies import get_audit_log_repository, get_monitoring_runner
from config.logging_config import RedactingFilter, get_logger
from infrastructure.cache.provider import (
    LEGACY_REVOKED_TOKEN_KEY_PREFIX,
    REVOKED_TOKEN_KEY_PREFIX,
    ProductionCacheProvider,
    build_revoked_token_key,
    reset_cache_provider,
)
from schemas.audit_log import AUDIT_LIFECYCLE_REQUESTED, AUDIT_LIFECYCLE_SUCCEEDED, AuditLogEntry
from services.monitoring.monitoring_runner import MonitoringRunner
from services.monitoring.source_registry import MonitoringSourceRegistry
from services.monitoring.update_processor import UpdateProcessor
import storage.audit_log_repository as alr
from storage.audit_log_repository import (
    RESERVATION_STATE_AUDIT_FAILED,
    RESERVATION_STATE_RECONCILED_FAILED,
    AuditLogRepository,
    DuplicateCorrelationError,
    _acquire_os_file_lock,
)
from storage.live_knowledge_repository import LiveKnowledgeRepository
from storage.monitoring_repository import MonitoringRepository

TEST_SECRET = "a5_security_closure_test_secret_key_32bytes_min!"
TEST_ISSUER = "legis_saas_auth_engine"
TEST_AUDIENCE = "seance-a5-closure"


def _configure_prod_env(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    env_vars = {
        "ENV": "production",
        "AUTH_PROVIDER": "production",
        "JWT_SECRET_KEY": TEST_SECRET,
        "JWT_ALGORITHM": "HS256",
        "JWT_ISSUER": TEST_ISSUER,
        "JWT_AUDIENCE": TEST_AUDIENCE,
        "RATE_LIMIT_ENABLED": "false",
        "LEGISLATIVE_MONITOR_ENABLED": "false",
        "MONITORING_DIR": str(tmp_path / "monitoring"),
        "AUDIT_DIR": str(tmp_path / "audit"),
        "LOGS_DIR": str(tmp_path / "logs"),
    }
    for k, v in env_vars.items():
        monkeypatch.setenv(k, v)
    from config.settings import settings

    for k, v in env_vars.items():
        val = Path(v) if k.endswith("_DIR") else (False if v == "false" else v)
        monkeypatch.setattr(settings, k, val, raising=False)
    monkeypatch.setattr(
        settings,
        "get_security_config_provenance",
        lambda: {
            name: {
                "name": name,
                "source": "deployment_env",
                "configured": True,
                "approved_for_production": True,
                "provider_name": None,
            }
            for name in ("ENV", "AUTH_PROVIDER", "JWT_SECRET_KEY", "JWT_ALGORITHM", "JWT_ISSUER", "JWT_AUDIENCE")
        },
        raising=False,
    )
    reset_auth_provider_for_testing(None)


def _make_entry(
    *,
    tenant_id: str = "org_a5",
    request_id: str = "req-a5-001",
    audit_id: str = "aud_sync_req_a5_001",
    status: str = AUDIT_LIFECYCLE_REQUESTED,
) -> AuditLogEntry:
    return AuditLogEntry(
        audit_id=audit_id,
        tenant_id=tenant_id,
        user_id="u_admin",
        action="MONITORING_SYNC_LIVE",
        resource="monitoring_sync_live",
        resource_id=request_id,
        status=status,
        request_id=request_id,
        details={"lifecycle_state": status, "result_category": "SYNC_REQUESTED"},
    )


# ---------------------------------------------------------------------------
# 1. OBS-A4.1-V2: Idempotent reconciliation recovery
# ---------------------------------------------------------------------------


def test_reconcile_incomplete_reservation_recovers_idempotently_after_post_log_crash(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    repo = AuditLogRepository(root_dir=tmp_path / "audit")
    req_id = "req-rec-postlog-01"
    repo.reserve_and_log(_make_entry(request_id=req_id, audit_id="aud_sync_req_01"))

    orig_atomic = alr._atomic_write_json_file

    def _crash_on_reconcile_marker(dest: Path, payload: dict[str, Any]) -> None:
        if payload.get("reservation_state") == RESERVATION_STATE_RECONCILED_FAILED:
            raise OSError("Simulated crash after FAILED JSONL append, before marker update")
        orig_atomic(dest, payload)

    monkeypatch.setattr(alr, "_atomic_write_json_file", _crash_on_reconcile_marker)
    with pytest.raises(OSError):
        repo.reconcile_incomplete_reservation(
            "org_a5", req_id, reconciled_by="ops_1", reason="interrupted reconcile"
        )

    # Marker stayed REQUESTED, while FAILED JSONL entry already landed
    mid = repo.inspect_correlation_reservation("org_a5", req_id)
    assert mid is not None
    assert mid["has_terminal_outcome"] is True
    assert mid["reservation"]["reservation_state"] == "REQUESTED"

    # Retrying reconciliation after recovery heals the marker cleanly with zero duplicate FAILED lines
    monkeypatch.setattr(alr, "_atomic_write_json_file", orig_atomic)
    rec = repo.reconcile_incomplete_reservation(
        "org_a5", req_id, reconciled_by="ops_1", reason="retry reconcile after crash"
    )
    assert rec.status == "FAILED"
    assert rec.details["result_category"] == "SYNC_RECONCILED_INCOMPLETE"

    # Repeated retry remains idempotent and preserves correlation lock
    rec_repeat = repo.reconcile_incomplete_reservation(
        "org_a5", req_id, reconciled_by="ops_1", reason="second safe retry"
    )
    assert rec_repeat.audit_id == rec.audit_id

    entries = repo.find_by_request_id("org_a5", req_id, "MONITORING_SYNC_LIVE")
    assert [e.status for e in reversed(entries)] == ["REQUESTED", "FAILED"]

    after = repo.inspect_correlation_reservation("org_a5", req_id)
    assert after is not None
    assert after["reservation"]["reservation_state"] == RESERVATION_STATE_RECONCILED_FAILED

    with pytest.raises(DuplicateCorrelationError):
        repo.reserve_and_log(_make_entry(request_id=req_id, audit_id="aud_sync_req_01_dup"))

    # Normal terminal SUCCEEDED attempts still reject reconciliation with ValueError
    done_req = "req-already-succeeded"
    repo.reserve_and_log(_make_entry(request_id=done_req, audit_id="aud_sync_req_done"))
    repo.log(_make_entry(request_id=done_req, audit_id="aud_sync_out_done", status=AUDIT_LIFECYCLE_SUCCEEDED))
    with pytest.raises(ValueError, match="already has a terminal outcome"):
        repo.reconcile_incomplete_reservation("org_a5", done_req, reconciled_by="ops_1", reason="bad")


# ---------------------------------------------------------------------------
# 2. OBS-A4.1-V3: Non-contention lock fast-fail & AUDIT_PERSISTENCE_FAILED marker
# ---------------------------------------------------------------------------


def test_non_contention_os_lock_error_fails_fast_without_30s_retry(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    lock_file = tmp_path / "fatal.lock"
    lock_file.write_bytes(b"")

    def _raise_unsupported(*args: Any, **kwargs: Any) -> None:
        raise OSError(errno.ENOLCK, "No locks available on unsupported FS")

    if hasattr(alr, "msvcrt"):
        monkeypatch.setattr(alr.msvcrt, "locking", _raise_unsupported)
    else:  # pragma: no cover
        monkeypatch.setattr(alr.fcntl, "flock", _raise_unsupported)

    import os

    fd = os.open(str(lock_file), os.O_CREAT | os.O_RDWR, 0o600)
    try:
        t0 = time.monotonic()
        with pytest.raises(OSError) as exc_info:
            _acquire_os_file_lock(fd, timeout_seconds=30.0)
        elapsed = time.monotonic() - t0
        assert exc_info.value.errno == errno.ENOLCK
        assert elapsed < 1.0, f"Expected immediate fail-fast, took {elapsed:.2f}s"
    finally:
        os.close(fd)


def test_lock_timeout_or_corrupt_jsonl_updates_marker_to_audit_failed(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    repo = AuditLogRepository(root_dir=tmp_path / "audit")

    # Case 1: Lock acquisition TimeoutError before log() updates marker to AUDIT_PERSISTENCE_FAILED
    req_timeout = "req-lock-timeout"
    with monkeypatch.context() as mp:
        mp.setattr(
            alr,
            "_acquire_os_file_lock",
            lambda fd, *, timeout_seconds=30.0: (_ for _ in ()).throw(TimeoutError("lock busy")),
        )
        with pytest.raises(TimeoutError):
            repo.reserve_and_log(_make_entry(request_id=req_timeout, audit_id="aud_timeout_1"))

    inspected_timeout = repo.inspect_correlation_reservation("org_a5", req_timeout)
    assert inspected_timeout is not None
    assert inspected_timeout["reservation"]["reservation_state"] == RESERVATION_STATE_AUDIT_FAILED

    # Case 2: Corrupt JSONL detected during find_by_request_id() updates marker to AUDIT_PERSISTENCE_FAILED
    req_corrupt = "req-corrupt-jsonl"
    tdir = tmp_path / "audit" / "org_a5"
    tdir.mkdir(parents=True, exist_ok=True)
    (tdir / "audit_2026-12-03.jsonl").write_text("{corrupt-json\n", encoding="utf-8")

    with pytest.raises(json.JSONDecodeError):
        repo.reserve_and_log(_make_entry(request_id=req_corrupt, audit_id="aud_corrupt_1"))

    marker_meta = alr._read_reservation_file(
        repo._reservation_path("org_a5", "MONITORING_SYNC_LIVE", req_corrupt)
    )
    assert marker_meta["reservation_state"] == RESERVATION_STATE_AUDIT_FAILED


# ---------------------------------------------------------------------------
# 3. OBS-A4-V2 / V3 / V4: Redis legacy migration safety
# ---------------------------------------------------------------------------


class _EdgeTestRedis:
    """Minimal Redis mock supporting TTL=-1, bytes keys, falsy SETEX, and case checks."""

    def __init__(self) -> None:
        self.store: dict[str, tuple[str, int]] = {}
        self.raw_keys: list[Any] = []
        self.falsy_setex: bool = False

    def exists(self, key: str) -> int:
        if key in self.store:
            return 1
        return 1 if key.encode("utf-8") in self.store else 0

    def ttl(self, key: str) -> int:
        if key not in self.store:
            return -2
        return self.store[key][1]

    def set(self, key: str, value: str) -> bool:
        if self.falsy_setex:
            return False
        self.store[key] = (str(value), -1)
        return True

    def setex(self, key: str, ttl_s: int, value: str) -> bool:
        if self.falsy_setex:
            return False
        self.store[key] = (str(value), int(ttl_s))
        return True

    def delete(self, *keys: str) -> int:
        removed = 0
        for k in keys:
            if self.store.pop(k, None) is not None:
                removed += 1
        return removed

    def scan_iter(self, match: str = "*", count: int = 100):
        # Emit explicit list including any seeded raw bytes keys
        out: list[Any] = list(self.raw_keys)
        for k in list(self.store.keys()):
            if k.startswith(match.rstrip("*")):
                out.append(k)
        return iter(out)


def test_redis_legacy_migration_truthiness_permanent_ttl_and_corrupt_bytes_isolation() -> None:
    # A. Falsy SETEX must fail closed on read-through and never delete raw key in batch migration
    r_falsy = _EdgeTestRedis()
    tok = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1MSJ9.sig123456"
    raw_key = f"{LEGACY_REVOKED_TOKEN_KEY_PREFIX}{tok}"
    r_falsy.store[raw_key] = ("1", 600)
    r_falsy.falsy_setex = True

    cache = ProductionCacheProvider(redis_client=r_falsy)
    assert cache.is_token_revoked(tok) is True  # fails closed cleanly
    assert raw_key in r_falsy.store
    assert build_revoked_token_key(tok) not in r_falsy.store

    res_falsy = cache.migrate_legacy_blacklist_keys()
    assert res_falsy["migrated"] == 0
    assert raw_key in r_falsy.store  # raw key preserved so revocation is never dropped!

    # B. TTL == -1 preserved as persistent (-1) + non-UTF-8 bytes skipped + uppercase hex recognized
    r_mix = _EdgeTestRedis()
    perm_tok = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1X3Blcm0ifQ.sigperm"
    perm_raw = f"{LEGACY_REVOKED_TOKEN_KEY_PREFIX}{perm_tok}"
    r_mix.store[perm_raw] = ("1", -1)
    upper_hex_key = f"{REVOKED_TOKEN_KEY_PREFIX}{'A' * 64}"
    r_mix.store[upper_hex_key] = ("1", 500)
    r_mix.raw_keys = [b"revoked:\xff\xfe\x00invalid"]

    cache_mix = ProductionCacheProvider(redis_client=r_mix)
    summary = cache_mix.migrate_legacy_blacklist_keys()
    assert summary == {"scanned": 2, "migrated": 1, "already_hashed": 1, "expired": 0}
    hashed_perm = build_revoked_token_key(perm_tok)
    assert r_mix.ttl(hashed_perm) == -1
    assert perm_raw not in r_mix.store
    assert cache_mix.is_token_revoked(perm_tok) is True


# ---------------------------------------------------------------------------
# 4. OBS-A4-V5: Exception arg, exc_info, & Redis URL credential redaction
# ---------------------------------------------------------------------------


def test_redacting_filter_and_error_handler_scrub_exceptions_tracebacks_and_redis_urls(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    secret_jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1X3NlYyIsInJvbGUiOiJBRE1JTiJ9.sigSecretPart99"
    redis_url_user = "redis://cacheuser:Sup3rS3cretRedisPwd!@redis-prod.internal:6379/0"
    redis_url_nopass = "redis://redis-prod.internal:6379/0"

    assert RedactingFilter.redact_text(redis_url_user) == "redis://cacheuser:[REDACTED_PASSWORD]@redis-prod.internal:6379/0"
    assert RedactingFilter.redact_text(redis_url_nopass) == redis_url_nopass

    rfilter = RedactingFilter()
    formatter = logging.Formatter("%(levelname)s | %(message)s")

    try:
        raise RuntimeError(f"Failed calling Bearer {secret_jwt} via {redis_url_user}")
    except RuntimeError as captured_exc:
        rec = logging.LogRecord(
            name="legislative_intel.api.errors",
            level=logging.ERROR,
            pathname=__file__,
            lineno=1,
            msg="Unhandled API error: %s",
            args=(captured_exc,),
            exc_info=None,
        )
        import sys
        rec.exc_info = sys.exc_info()
        assert rfilter.filter(rec) is True
        rendered = formatter.format(rec)
        assert secret_jwt not in rendered
        assert "Sup3rS3cretRedisPwd!" not in rendered
        assert "eyJhbGciOiJIUzI1NiI" not in rendered
        assert "[REDACTED_PASSWORD]" in rendered

    # Also test FastAPI generic_exception_handler emits scrubbed error details
    _configure_prod_env(monkeypatch, tmp_path)
    app = create_app()

    @app.get("/_test_boom_a5")
    def _boom_route() -> None:
        raise RuntimeError(f"Upstream error Bearer {secret_jwt} on {redis_url_user}")

    test_logger = get_logger("api.errors")
    captured_messages: list[str] = []

    class _MemHandler(logging.Handler):
        def emit(self, record: logging.LogRecord) -> None:
            rfilter.filter(record)
            captured_messages.append(formatter.format(record))

    mh = _MemHandler()
    test_logger.addHandler(mh)
    try:
        client = TestClient(app, raise_server_exceptions=False)
        resp = client.get("/_test_boom_a5")
        assert resp.status_code == 500
        assert captured_messages, "Expected generic exception handler to log record"
        combined = "\n".join(captured_messages)
        assert secret_jwt not in combined
        assert "Sup3rS3cretRedisPwd!" not in combined
    finally:
        test_logger.removeHandler(mh)


# ---------------------------------------------------------------------------
# 5. SEC-A2-V4: POST /api/v1/monitoring/check pins live_fetch=False & compatibility
# ---------------------------------------------------------------------------


def test_sec_a2_v4_monitoring_check_pins_live_fetch_false_across_all_roles(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _configure_prod_env(monkeypatch, tmp_path)
    mon_dir = tmp_path / "monitoring"
    live_dir = tmp_path / "live"
    mon_dir.mkdir(parents=True, exist_ok=True)
    live_dir.mkdir(parents=True, exist_ok=True)

    mon_repo = MonitoringRepository(monitoring_root=mon_dir)
    live_repo = LiveKnowledgeRepository(storage_dir=live_dir)
    reg = MonitoringSourceRegistry(state_path=mon_dir / "source_registry_state.json")
    proc = UpdateProcessor(monitoring_repo=mon_repo, live_knowledge_repo=live_repo)

    seen_live_flags: list[bool] = []
    # Even if runner is constructed with enable_live_fetch=True, /check MUST pin live_fetch=False!
    runner = MonitoringRunner(
        source_registry=reg,
        monitoring_repo=mon_repo,
        update_processor=proc,
        max_retries=0,
        enable_live_fetch=True,
    )

    def _spy_source_check(source_id: str, jurisdiction: str, enable_live_fetch: bool = False) -> dict[str, Any]:
        seen_live_flags.append(bool(enable_live_fetch))
        return {
            "source_id": source_id,
            "success": True,
            "new_bills": 0,
            "changed_bills": 0,
            "document_changes": 0,
            "bills_checked": 0,
            "live_check_performed": False,
            "check_mode": "self_check",
            "retries_used": 0,
            "tls_degraded": False,
        }

    runner._check_source = _spy_source_check  # type: ignore[method-assign]
    app = create_app()
    app.dependency_overrides[get_monitoring_runner] = lambda: runner
    app.dependency_overrides[get_audit_log_repository] = lambda: AuditLogRepository(root_dir=tmp_path / "audit")
    client = TestClient(app)

    try:
        # Task 1.20B-D2: POST /api/v1/monitoring/check enforces fail-closed ADMIN/OWNER RBAC
        # AND preserves SEC-A2-V4 live_fetch=False pin for authorized callers.
        role_matrix = [
            (None, 401),
            ("VIEWER", 403),
            ("MEMBER", 403),
            ("OWNER", 200),
            ("ADMIN", 200),
        ]
        for role, expected_status in role_matrix:
            headers = {}
            if role is not None:
                tok = create_session_token(
                    user_id=f"u_{role.lower()}",
                    tenant_id="org_check",
                    role=role,
                    secret_key=TEST_SECRET,
                    issuer=TEST_ISSUER,
                    audience=TEST_AUDIENCE,
                )
                headers["Authorization"] = f"Bearer {tok}"
            seen_live_flags.clear()
            resp = client.post("/api/v1/monitoring/check", headers=headers)
            assert resp.status_code == expected_status
            if expected_status == 200:
                assert resp.json()["trigger"] == "manual_api"
                assert seen_live_flags and all(flag is False for flag in seen_live_flags)
            else:
                assert not seen_live_flags
    finally:
        app.dependency_overrides.clear()
