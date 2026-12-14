"""
tests/test_task_1_20b_a4_1_multiworker_idempotency.py
=======================================================
Task 1.20B-A4.1 — Real OS multi-process verification of atomic correlation
idempotency and crash/recovery semantics for POST /api/v1/monitoring/sync-live.

Every multi-worker test spawns separate OS subprocesses (`subprocess.Popen`)
synchronized with filesystem readiness/go barriers, recording real OS PIDs,
HTTP responses, synchronization execution counts, and JSONL audit trails.
"""

from __future__ import annotations

import argparse
import json
import logging
import os
from pathlib import Path
import subprocess
import sys
import time
from typing import Any, Optional

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
THIS_FILE = Path(__file__).resolve()
PYTHON_EXE = Path(sys.executable)

ALL_SOURCES = (
    "central_lok_sabha",
    "central_rajya_sabha",
    "central_prs",
    "state_andhra_pradesh",
    "state_karnataka",
    "state_kerala",
    "state_telangana",
)

TEST_JWT_SECRET = "a4_1_multiworker_atomic_reservation_secret_key_32b!"
TEST_JWT_ISSUER = "legis_saas_auth_engine"
TEST_JWT_AUDIENCE = "task-1-20b-a4-1-workers"


# ---------------------------------------------------------------------------
# Subprocess worker entrypoint (executed when invoked with --worker <cfg>)
# ---------------------------------------------------------------------------


def _append_marker(marker_path: Path, payload: dict[str, Any]) -> None:
    """Append a structured single-line marker record with fsync durability."""
    marker_path.parent.mkdir(parents=True, exist_ok=True)
    line = json.dumps(payload, separators=(",", ":")) + "\n"
    with open(marker_path, "a", encoding="utf-8") as fh:
        fh.write(line)
        fh.flush()
        os.fsync(fh.fileno())


def _run_worker_process(cfg_path: Path) -> int:
    """Execute one isolated FastAPI worker attempt in its own OS process."""
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    for key, value in cfg["env"].items():
        os.environ[key] = str(value)

    if str(REPO_ROOT) not in sys.path:
        sys.path.insert(0, str(REPO_ROOT))

    try:
        from fastapi.testclient import TestClient
        from api.app import create_app
        from api.auth.provider import create_session_token, reset_auth_provider_for_testing
        from api.dependencies import get_audit_log_repository, get_monitoring_runner
        from services.monitoring.monitoring_runner import MonitoringRunner
        from services.monitoring.source_registry import MonitoringSourceRegistry
        from services.monitoring.update_processor import UpdateProcessor
        from storage.audit_log_repository import AuditLogRepository
        from storage.live_knowledge_repository import LiveKnowledgeRepository
        from storage.monitoring_repository import MonitoringRepository

        mon_dir = Path(cfg["mon_dir"])
        live_dir = Path(cfg["live_dir"])
        audit_dir = Path(cfg["audit_dir"])
        marker_file = Path(cfg["marker_file"])
        mode = cfg.get("mode", "normal")
        request_id = cfg["request_id"]
        tenant_id = cfg["tenant_id"]
        user_id = cfg["user_id"]

        mon_repo = MonitoringRepository(monitoring_root=mon_dir)
        live_repo = LiveKnowledgeRepository(storage_dir=live_dir)
        registry = MonitoringSourceRegistry(state_path=mon_dir / "source_registry_state.json")
        processor = UpdateProcessor(monitoring_repo=mon_repo, live_knowledge_repo=live_repo)
        audit_repo: AuditLogRepository
        if mode in {
            "crash_after_reservation",
            "crash_after_requested",
            "crash_before_outcome",
            "fail_audit_log",
            "fail_audit_verify",
        }:
            class _InstrumentedAuditRepo(AuditLogRepository):
                def log(self, entry: Any) -> Any:
                    if mode == "fail_audit_log":
                        raise OSError("Simulated audit storage write failure during reservation")
                    if mode == "crash_after_reservation" and entry.status == "REQUESTED":
                        _append_marker(
                            marker_file,
                            {
                                "event": "crash_after_reservation",
                                "pid": os.getpid(),
                                "request_id": request_id,
                            },
                        )
                        os._exit(91)
                    if mode == "crash_before_outcome" and entry.status in {"SUCCEEDED", "FAILED"}:
                        _append_marker(
                            marker_file,
                            {
                                "event": "crash_before_outcome",
                                "pid": os.getpid(),
                                "request_id": request_id,
                            },
                        )
                        os._exit(94)
                    return super().log(entry)

                def verify_entry_persisted(
                    self,
                    tenant_id_arg: str,
                    audit_id: str,
                    date_str: Optional[str] = None,
                ) -> bool:
                    if mode == "fail_audit_verify":
                        return False
                    return super().verify_entry_persisted(tenant_id_arg, audit_id, date_str)

                def reserve_and_log(self, entry: Any) -> Any:
                    res = super().reserve_and_log(entry)
                    if mode == "crash_after_requested":
                        _append_marker(
                            marker_file,
                            {
                                "event": "crash_after_requested",
                                "pid": os.getpid(),
                                "request_id": request_id,
                                "audit_id": res.audit_id,
                            },
                        )
                        os._exit(92)
                    return res

            audit_repo = _InstrumentedAuditRepo(root_dir=audit_dir)
        else:
            audit_repo = AuditLogRepository(root_dir=audit_dir)

        orig_log = audit_repo.log

        sync_calls = {"count": 0}

        def _sync_source_cb() -> list[Any]:
            sync_calls["count"] += 1
            start_ts = time.time()
            _append_marker(
                marker_file,
                {
                    "event": "sync_started",
                    "pid": os.getpid(),
                    "request_id": request_id,
                    "start_ts": start_ts,
                },
            )
            if mode == "crash_during_sync":
                os._exit(93)
            sleep_seconds = float(cfg.get("sleep_seconds", 0.0))
            if sleep_seconds > 0:
                time.sleep(sleep_seconds)
            end_ts = time.time()
            _append_marker(
                marker_file,
                {
                    "event": "sync_finished",
                    "pid": os.getpid(),
                    "request_id": request_id,
                    "start_ts": start_ts,
                    "end_ts": end_ts,
                },
            )
            return []

        runner = MonitoringRunner(
            source_registry=registry,
            monitoring_repo=mon_repo,
            update_processor=processor,
            max_retries=0,
            source_overrides={
                src: (_sync_source_cb if src == "central_lok_sabha" else (lambda: []))
                for src in ALL_SOURCES
            },
        )

        # Optional failure/crash instrumentation hooks
        if mode == "fail_reservation_unwritable":
            # Block creation of `_reservations/<digest>.json` by turning `_reservations` into a file.
            tdir = audit_dir / tenant_id
            tdir.mkdir(parents=True, exist_ok=True)
            blocker = tdir / "_reservations"
            if not blocker.exists():
                blocker.write_text("not-a-directory", encoding="utf-8")

        app = create_app()
        app.dependency_overrides[get_monitoring_runner] = lambda: runner
        app.dependency_overrides[get_audit_log_repository] = lambda: audit_repo
        reset_auth_provider_for_testing(None)

        token = create_session_token(
            user_id=user_id,
            tenant_id=tenant_id,
            role="ADMIN",
            secret_key=cfg["env"]["JWT_SECRET_KEY"],
            issuer=cfg["env"]["JWT_ISSUER"],
            audience=cfg["env"]["JWT_AUDIENCE"],
        )

        # Optionally emit concurrent noise events during a contention race
        noise_count = int(cfg.get("noise_events", 0))
        ready_file = cfg.get("ready_file")
        if ready_file:
            Path(ready_file).write_text(str(os.getpid()), encoding="utf-8")

        go_file = cfg.get("go_file")
        if go_file:
            deadline = time.time() + 60.0
            while not Path(go_file).exists() and time.time() < deadline:
                time.sleep(0.005)

        if noise_count > 0:
            from schemas.audit_log import AuditLogEntry

            for idx in range(noise_count):
                orig_log(
                    AuditLogEntry(
                        audit_id=f"aud_noise_{os.getpid()}_{idx}",
                        tenant_id=tenant_id,
                        user_id="noise_worker",
                        action="NOISE_AUDIT_WRITE",
                        resource="contention_probe",
                        resource_id=f"noise_res_{os.getpid()}_{idx}",
                        status="SUCCESS",
                        request_id=f"noise-{os.getpid()}-{idx}",
                    )
                )
            Path(cfg["result_file"]).write_text(
                json.dumps({"pid": os.getpid(), "status_code": 0, "noise_written": noise_count, "sync_calls": 0}),
                encoding="utf-8",
            )
            return 0

        delay_after_go = float(cfg.get("delay_after_go", 0.0))
        if delay_after_go > 0:
            time.sleep(delay_after_go)

        client = TestClient(app)
        resp = client.post(
            "/api/v1/monitoring/sync-live",
            headers={
                "Authorization": f"Bearer {token}",
                "X-Request-ID": request_id,
            },
        )
        result_payload = {
            "pid": os.getpid(),
            "request_id": request_id,
            "mode": mode,
            "status_code": resp.status_code,
            "body": resp.json(),
            "sync_calls": sync_calls["count"],
        }
        Path(cfg["result_file"]).write_text(json.dumps(result_payload), encoding="utf-8")
        return 0
    finally:
        logging.shutdown()


# ---------------------------------------------------------------------------
# Parent-side orchestration helpers
# ---------------------------------------------------------------------------


def _build_isolated_env(root: Path) -> dict[str, str]:
    """Construct complete isolated environment pointing all storage inside ``root``."""
    return {
        "ENV": "production",
        "AUTH_PROVIDER": "production",
        "JWT_SECRET_KEY": TEST_JWT_SECRET,
        "JWT_ALGORITHM": "HS256",
        "JWT_ISSUER": TEST_JWT_ISSUER,
        "JWT_AUDIENCE": TEST_JWT_AUDIENCE,
        "RATE_LIMIT_ENABLED": "false",
        "LEGISLATIVE_MONITOR_ENABLED": "false",
        "LOGS_DIR": str(root / "logs"),
        "MONITORING_DIR": str(root / "monitoring"),
        "AUDIT_DIR": str(root / "audit"),
        "TENANTS_DIR": str(root / "tenants"),
        "USERS_DIR": str(root / "users"),
        "WATCHLIST_DIR": str(root / "watchlists"),
        "PORTFOLIO_DIR": str(root / "portfolios"),
        "ALERTS_DIR": str(root / "alerts"),
        "AI_USAGE_DIR": str(root / "ai_usage"),
        "ALERT_GROUPS_DIR": str(root / "alerts" / "groups"),
        "ALERT_DIGESTS_DIR": str(root / "alerts" / "digests"),
        "ALERT_DELIVERIES_DIR": str(root / "alerts" / "deliveries"),
    }


def _configure_parent_env(env_map: dict[str, str]) -> None:
    """Configure parent process settings when instantiating AuditLogRepository for verification."""
    for key, value in env_map.items():
        os.environ[key] = value


def _init_workspace(tmp_path: Path) -> dict[str, Path]:
    """Create isolated monitoring, live_knowledge, and audit directories."""
    paths = {
        "root": tmp_path,
        "mon_dir": tmp_path / "monitoring",
        "live_dir": tmp_path / "live_knowledge",
        "audit_dir": tmp_path / "audit",
        "marker_file": tmp_path / "sync_markers.jsonl",
        "work_dir": tmp_path / "workers",
    }
    for key in ("mon_dir", "live_dir", "audit_dir", "work_dir"):
        paths[key].mkdir(parents=True, exist_ok=True)
    return paths


def _spawn_barrier_workers(
    *,
    paths: dict[str, Path],
    env_map: dict[str, str],
    worker_specs: list[dict[str, Any]],
    timeout_seconds: float = 90.0,
) -> tuple[list[dict[str, Any]], list[int]]:
    """
    Launch worker OS subprocesses, wait until all workers have completed FastAPI
    initialization (ready barrier), release them simultaneously (go barrier),
    and return parsed worker results plus exit codes.
    """
    go_file = paths["work_dir"] / f"go_{int(time.time() * 1000)}.flag"
    procs: list[tuple[subprocess.Popen[str], Path, Path, Any]] = []
    ready_files: list[Path] = []

    for idx, spec in enumerate(worker_specs):
        ready_file = paths["work_dir"] / f"ready_{idx}_{spec['name']}.flag"
        result_file = paths["work_dir"] / f"result_{idx}_{spec['name']}.json"
        cfg_file = paths["work_dir"] / f"cfg_{idx}_{spec['name']}.json"
        log_file = paths["work_dir"] / f"stdout_{idx}_{spec['name']}.log"

        cfg = {
            "env": env_map,
            "mon_dir": str(paths["mon_dir"]),
            "live_dir": str(paths["live_dir"]),
            "audit_dir": str(paths["audit_dir"]),
            "marker_file": str(paths["marker_file"]),
            "tenant_id": spec.get("tenant_id", "org_mw"),
            "user_id": spec.get("user_id", f"u_admin_{idx}"),
            "request_id": spec["request_id"],
            "mode": spec.get("mode", "normal"),
            "sleep_seconds": spec.get("sleep_seconds", 0.0),
            "delay_after_go": spec.get("delay_after_go", 0.0),
            "noise_events": spec.get("noise_events", 0),
            "ready_file": str(ready_file),
            "go_file": str(go_file),
            "result_file": str(result_file),
        }
        cfg_file.write_text(json.dumps(cfg), encoding="utf-8")
        out_fh = open(log_file, "w", encoding="utf-8")
        proc = subprocess.Popen(
            [str(PYTHON_EXE), str(THIS_FILE), "--worker", str(cfg_file)],
            stdout=out_fh,
            stderr=subprocess.STDOUT,
            text=True,
        )
        procs.append((proc, result_file, log_file, out_fh))
        ready_files.append(ready_file)

    try:
        # Wait for every OS process to become ready before dropping the starting gate.
        deadline = time.time() + timeout_seconds
        while not all(rf.exists() for rf in ready_files):
            for (proc, _, log_file, _), rf in zip(procs, ready_files):
                exit_code = proc.poll()
                if exit_code is not None and not rf.exists():
                    out_txt = log_file.read_text(encoding="utf-8", errors="replace")[-1500:]
                    raise RuntimeError(
                        f"Worker exited prematurely (code={exit_code}) before signaling ready:\n{out_txt}"
                    )
            if time.time() >= deadline:
                missing = [rf.name for rf in ready_files if not rf.exists()]
                raise TimeoutError(f"Workers failed to reach ready barrier: {missing}")
            time.sleep(0.02)

        go_file.write_text("GO", encoding="utf-8")

        exit_codes: list[int] = []
        results: list[dict[str, Any]] = []
        for (proc, result_file, log_file, _), rf in zip(procs, ready_files):
            code = proc.wait(timeout=timeout_seconds)
            exit_codes.append(code)
            if result_file.exists():
                results.append(json.loads(result_file.read_text(encoding="utf-8")))
            else:
                real_pid = int(rf.read_text(encoding="utf-8").strip()) if rf.exists() else proc.pid
                stderr_preview = log_file.read_text(encoding="utf-8", errors="replace")[-1000:]
                results.append(
                    {
                        "pid": real_pid,
                        "status_code": None,
                        "exit_code": code,
                        "stderr_preview": stderr_preview,
                    }
                )
        return results, exit_codes
    finally:
        for proc, _, _, out_fh in procs:
            if proc.poll() is None:
                proc.kill()
            out_fh.close()


def _read_markers(marker_path: Path) -> list[dict[str, Any]]:
    if not marker_path.exists():
        return []
    return [
        json.loads(line)
        for line in marker_path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]


def _read_all_tenant_jsonl(audit_dir: Path, tenant_id: str) -> list[dict[str, Any]]:
    """Parse every line across tenant JSONL files, asserting zero corrupt lines."""
    tdir = audit_dir / tenant_id
    records: list[dict[str, Any]] = []
    for fpath in sorted(tdir.glob("audit_*.jsonl")):
        for line in fpath.read_text(encoding="utf-8").splitlines():
            if line.strip():
                records.append(json.loads(line))
    return records


# ---------------------------------------------------------------------------
# Required Multi-Process Tests 1..10 (Real OS Subprocesses)
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("worker_count", [2, 5, 10])
def test_identical_request_id_simultaneous_os_workers_single_execution(
    tmp_path: Path,
    worker_count: int,
) -> None:
    """
    Tests 1, 2, 3: 2, 5, and 10 OS worker processes race simultaneously with the
    exact same X-Request-ID. Strictly one acquires the reservation and executes sync.
    """
    paths = _init_workspace(tmp_path)
    env_map = _build_isolated_env(tmp_path)
    _configure_parent_env(env_map)

    from storage.audit_log_repository import AuditLogRepository

    req_id = f"req-race-{worker_count}w"
    specs = [
        {
            "name": f"w{i}",
            "request_id": req_id,
            "user_id": f"u_worker_{i}",
            "sleep_seconds": 0.25,
        }
        for i in range(worker_count)
    ]
    results, exit_codes = _spawn_barrier_workers(
        paths=paths, env_map=env_map, worker_specs=specs
    )

    assert all(code == 0 for code in exit_codes), f"Worker errors: {results}"
    pids = {r["pid"] for r in results}
    assert len(pids) == worker_count, "Expected distinct OS process PIDs for every worker"

    winners = [r for r in results if r["status_code"] == 200]
    rejected = [r for r in results if r["status_code"] == 409]
    assert len(winners) == 1, f"Expected strictly 1 HTTP 200 winner, got: {results}"
    assert len(rejected) == worker_count - 1, f"Expected {worker_count - 1} HTTP 409 rejections, got: {results}"

    for r in rejected:
        assert r["body"]["error"]["code"] == "DUPLICATE_REQUEST_CORRELATION_ID"
        assert r["body"]["error"]["details"]["sync_executed"] is False
        assert r["sync_calls"] == 0

    markers = [m for m in _read_markers(paths["marker_file"]) if m["event"] == "sync_started"]
    assert len(markers) == 1
    assert markers[0]["pid"] == winners[0]["pid"]

    entries = AuditLogRepository(root_dir=paths["audit_dir"]).find_by_request_id(
        tenant_id="org_mw", request_id=req_id, action="MONITORING_SYNC_LIVE"
    )
    statuses = [e.status for e in reversed(entries)]
    assert statuses == ["REQUESTED", "SUCCEEDED"]


def test_different_request_ids_execute_concurrently_across_os_workers(tmp_path: Path) -> None:
    """
    Test 4: Different X-Request-IDs across separate OS processes execute
    synchronization concurrently (overlapping timestamps), without cross-process
    lock starvation.
    """
    paths = _init_workspace(tmp_path)
    env_map = _build_isolated_env(tmp_path)
    _configure_parent_env(env_map)

    from storage.audit_log_repository import AuditLogRepository

    specs = [
        {
            "name": f"uniq_{i}",
            "request_id": f"req-concurrent-{i}",
            "user_id": f"u_conc_{i}",
            "sleep_seconds": 0.60,
        }
        for i in range(3)
    ]
    results, exit_codes = _spawn_barrier_workers(
        paths=paths, env_map=env_map, worker_specs=specs
    )

    assert exit_codes == [0, 0, 0]
    assert all(r["status_code"] == 200 for r in results)
    assert len({r["pid"] for r in results}) == 3

    finished = [m for m in _read_markers(paths["marker_file"]) if m["event"] == "sync_finished"]
    assert len(finished) == 3
    max_start = max(m["start_ts"] for m in finished)
    min_end = min(m["end_ts"] for m in finished)
    assert max_start < min_end, (
        f"Expected overlapping execution windows across distinct correlation IDs, got {finished}"
    )

    repo = AuditLogRepository(root_dir=paths["audit_dir"])
    for spec in specs:
        entries = repo.find_by_request_id("org_mw", spec["request_id"], "MONITORING_SYNC_LIVE")
        assert [e.status for e in reversed(entries)] == ["REQUESTED", "SUCCEEDED"]


def test_crash_after_reservation_blocks_retry_and_supports_explicit_reconciliation(
    tmp_path: Path,
) -> None:
    """
    Tests 5 & 8a: Worker 1 crashes immediately after O_CREAT|O_EXCL reservation
    (before writing REQUESTED JSONL). OS releases file lock on crash; reservation
    file remains locked against re-execution; competing retry gets 409; explicit
    reconciliation records auditable FAILED without freeing the correlation ID.
    """
    paths = _init_workspace(tmp_path)
    env_map = _build_isolated_env(tmp_path)
    _configure_parent_env(env_map)

    from storage.audit_log_repository import (
        RESERVATION_STATE_RECONCILED_FAILED,
        RESERVATION_STATE_RESERVED,
        AuditLogRepository,
    )

    req_id = "req-crash-after-res"
    res1, codes1 = _spawn_barrier_workers(
        paths=paths,
        env_map=env_map,
        worker_specs=[{"name": "crash_res", "request_id": req_id, "mode": "crash_after_reservation"}],
    )
    assert codes1 == [91]
    assert _read_markers(paths["marker_file"]) == [
        {"event": "crash_after_reservation", "pid": res1[0]["pid"], "request_id": req_id}
    ]

    # Worker 2 retries exact same X-Request-ID -> must be rejected (HTTP 409, zero sync).
    res2, codes2 = _spawn_barrier_workers(
        paths=paths,
        env_map=env_map,
        worker_specs=[{"name": "retry_after_res_crash", "request_id": req_id, "mode": "normal"}],
    )
    assert codes2 == [0]
    assert res2[0]["status_code"] == 409
    assert res2[0]["body"]["error"]["code"] == "DUPLICATE_REQUEST_CORRELATION_ID"
    assert res2[0]["body"]["error"]["details"]["reservation_state"] == RESERVATION_STATE_RESERVED
    assert res2[0]["body"]["error"]["details"]["sync_executed"] is False
    assert res2[0]["sync_calls"] == 0

    repo = AuditLogRepository(root_dir=paths["audit_dir"])
    inspected = repo.inspect_correlation_reservation("org_mw", req_id)
    assert inspected is not None
    assert inspected["reservation_exists"] is True
    assert inspected["reservation"]["reservation_state"] == RESERVATION_STATE_RESERVED
    assert inspected["has_terminal_outcome"] is False

    rec = repo.reconcile_incomplete_reservation(
        "org_mw",
        req_id,
        reconciled_by="admin_ops",
        reason="Worker died right after O_CREAT|O_EXCL reservation",
    )
    assert rec.status == "FAILED"
    assert rec.details["result_category"] == "SYNC_RECONCILED_INCOMPLETE"

    # Worker 3 retry STILL rejected after reconciliation -> never silently unlocked.
    res3, codes3 = _spawn_barrier_workers(
        paths=paths,
        env_map=env_map,
        worker_specs=[{"name": "retry_after_reconcile", "request_id": req_id, "mode": "normal"}],
    )
    assert codes3 == [0]
    assert res3[0]["status_code"] == 409
    assert res3[0]["body"]["error"]["details"]["reservation_state"] == RESERVATION_STATE_RECONCILED_FAILED
    assert res3[0]["sync_calls"] == 0


def test_crash_after_requested_blocks_retry_and_preserves_durable_requested(
    tmp_path: Path,
) -> None:
    """
    Tests 6 & 8b: Worker 1 persists durable REQUESTED entry and crashes before
    calling monitoring_runner.run_once. Second worker retrying same X-Request-ID
    receives 409, durable REQUESTED stays intact, and explicit reconciliation closes it.
    """
    paths = _init_workspace(tmp_path)
    env_map = _build_isolated_env(tmp_path)
    _configure_parent_env(env_map)

    from storage.audit_log_repository import RESERVATION_STATE_REQUESTED, AuditLogRepository

    req_id = "req-crash-after-requested"
    _, codes1 = _spawn_barrier_workers(
        paths=paths,
        env_map=env_map,
        worker_specs=[{"name": "crash_req", "request_id": req_id, "mode": "crash_after_requested"}],
    )
    assert codes1 == [92]

    repo = AuditLogRepository(root_dir=paths["audit_dir"])
    entries = repo.find_by_request_id("org_mw", req_id, "MONITORING_SYNC_LIVE")
    assert [e.status for e in entries] == ["REQUESTED"]
    assert not [m for m in _read_markers(paths["marker_file"]) if m["event"] == "sync_started"]

    res2, codes2 = _spawn_barrier_workers(
        paths=paths,
        env_map=env_map,
        worker_specs=[{"name": "retry_after_req_crash", "request_id": req_id, "mode": "normal"}],
    )
    assert codes2 == [0]
    assert res2[0]["status_code"] == 409
    assert res2[0]["body"]["error"]["details"]["reservation_state"] == RESERVATION_STATE_REQUESTED
    assert res2[0]["body"]["error"]["details"]["sync_executed"] is False
    assert res2[0]["sync_calls"] == 0

    rec = repo.reconcile_incomplete_reservation(
        "org_mw",
        req_id,
        reconciled_by="admin_ops",
        reason="Confirmed crash after REQUESTED persistence",
    )
    assert rec.details["initial_audit_id"] == entries[0].audit_id
    entries_after = repo.find_by_request_id("org_mw", req_id, "MONITORING_SYNC_LIVE")
    assert [e.status for e in reversed(entries_after)] == ["REQUESTED", "FAILED"]


def test_crash_during_execution_and_before_outcome_blocks_retry_while_inflight_also_rejects(
    tmp_path: Path,
) -> None:
    """
    Tests 7, 8c & Section 3 crash/in-flight cases:
    (A) Worker 1 crashes mid-sync -> Worker 2 retrying gets 409 (no double run);
        new X-Request-ID executes cleanly for operator recovery.
    (B) Worker 1 crashes AFTER sync completed before final outcome JSONL write ->
        Worker 2 retrying gets 409 (never repeats already-completed sync).
    (C) Worker 2 arrives WHILE Worker 1 is actively running sync -> Worker 2 gets
        immediate 409 while Worker 1 finishes with 200.
    """
    paths = _init_workspace(tmp_path)
    env_map = _build_isolated_env(tmp_path)
    _configure_parent_env(env_map)

    from storage.audit_log_repository import AuditLogRepository

    repo = AuditLogRepository(root_dir=paths["audit_dir"])

    # (A) Crash mid-sync
    req_mid = "req-crash-mid-sync"
    _, codes_mid = _spawn_barrier_workers(
        paths=paths,
        env_map=env_map,
        worker_specs=[{"name": "crash_mid", "request_id": req_mid, "mode": "crash_during_sync"}],
    )
    assert codes_mid == [93]

    retry_mid, retry_mid_codes = _spawn_barrier_workers(
        paths=paths,
        env_map=env_map,
        worker_specs=[{"name": "retry_mid", "request_id": req_mid, "mode": "normal"}],
    )
    assert retry_mid_codes == [0]
    assert retry_mid[0]["status_code"] == 409
    assert retry_mid[0]["sync_calls"] == 0
    assert len([m for m in _read_markers(paths["marker_file"]) if m["request_id"] == req_mid]) == 1

    # Fresh operator correlation ID succeeds normally
    fresh_res, fresh_codes = _spawn_barrier_workers(
        paths=paths,
        env_map=env_map,
        worker_specs=[{"name": "fresh_recovery", "request_id": "req-fresh-recovery", "mode": "normal"}],
    )
    assert fresh_codes == [0]
    assert fresh_res[0]["status_code"] == 200

    # (B) Crash after sync completed, before final SUCCEEDED outcome audit write
    req_pre_out = "req-crash-before-outcome"
    _, codes_out = _spawn_barrier_workers(
        paths=paths,
        env_map=env_map,
        worker_specs=[{"name": "crash_pre_out", "request_id": req_pre_out, "mode": "crash_before_outcome"}],
    )
    assert codes_out == [94]
    retry_out, retry_out_codes = _spawn_barrier_workers(
        paths=paths,
        env_map=env_map,
        worker_specs=[{"name": "retry_pre_out", "request_id": req_pre_out, "mode": "normal"}],
    )
    assert retry_out_codes == [0]
    assert retry_out[0]["status_code"] == 409
    assert retry_out[0]["sync_calls"] == 0
    # Exactly 1 sync_started + 1 sync_finished from crashed worker, ZERO SUCCEEDED entries
    pre_out_entries = repo.find_by_request_id("org_mw", req_pre_out, "MONITORING_SYNC_LIVE")
    assert [e.status for e in pre_out_entries] == ["REQUESTED"]
    assert len([m for m in _read_markers(paths["marker_file"]) if m["request_id"] == req_pre_out and m["event"] == "sync_started"]) == 1

    # (C) Second worker arrives while first worker is actively running slow sync
    req_inflight = "req-inflight-race"
    inflight_res, inflight_codes = _spawn_barrier_workers(
        paths=paths,
        env_map=env_map,
        worker_specs=[
            {"name": "holder", "request_id": req_inflight, "sleep_seconds": 0.8},
            {"name": "challenger", "request_id": req_inflight, "delay_after_go": 0.2},
        ],
    )
    assert inflight_codes == [0, 0]
    by_code = {r["status_code"]: r for r in inflight_res}
    assert set(by_code.keys()) == {200, 409}
    assert by_code[409]["body"]["error"]["details"]["reservation_state"] in {"RESERVED", "REQUESTED"}
    assert by_code[409]["sync_calls"] == 0
    assert [e.status for e in reversed(repo.find_by_request_id("org_mw", req_inflight, "MONITORING_SYNC_LIVE"))] == [
        "REQUESTED",
        "SUCCEEDED",
    ]


@pytest.mark.parametrize(
    "failure_mode,req_id",
    [
        ("fail_audit_log", "req-audit-fail-log"),
        ("fail_audit_verify", "req-audit-fail-verify"),
        ("fail_reservation_unwritable", "req-audit-fail-resdir"),
    ],
)
def test_audit_persistence_failure_during_reservation_never_executes_sync(
    tmp_path: Path,
    failure_mode: str,
    req_id: str,
) -> None:
    """
    Test 9: Failure during pre-execution audit persistence or reservation write
    returns HTTP 500 AUDIT_PERSISTENCE_FAILED with zero synchronization calls.
    """
    paths = _init_workspace(tmp_path)
    env_map = _build_isolated_env(tmp_path)
    _configure_parent_env(env_map)

    results, codes = _spawn_barrier_workers(
        paths=paths,
        env_map=env_map,
        worker_specs=[{"name": failure_mode, "request_id": req_id, "mode": failure_mode}],
    )
    assert codes == [0]
    assert results[0]["status_code"] == 500
    assert results[0]["body"]["error"]["code"] == "AUDIT_PERSISTENCE_FAILED"
    assert results[0]["body"]["error"]["details"]["sync_executed"] is False
    assert results[0]["sync_calls"] == 0
    assert _read_markers(paths["marker_file"]) == []


def test_multiworker_race_under_heavy_write_contention(tmp_path: Path) -> None:
    """
    Test 10: 8 sync OS workers (4 duplicate X-Request-ID, 4 distinct X-Request-IDs)
    race concurrently with 2 dedicated OS noise-writer processes hammering the same
    tenant audit log via .audit.lock. Verifies zero corrupt JSONL lines, exact
    single-execution guarantees, and clean REQUESTED->SUCCEEDED lifecycles.
    """
    paths = _init_workspace(tmp_path)
    env_map = _build_isolated_env(tmp_path)
    _configure_parent_env(env_map)

    from storage.audit_log_repository import AuditLogRepository

    specs: list[dict[str, Any]] = [
        {"name": f"dup_{i}", "request_id": "req-contention-dup", "sleep_seconds": 0.1}
        for i in range(4)
    ] + [
        {"name": f"uniq_{i}", "request_id": f"req-contention-uniq-{i}", "sleep_seconds": 0.1}
        for i in range(4)
    ] + [
        {"name": f"noise_{i}", "request_id": f"noise-{i}", "noise_events": 40}
        for i in range(2)
    ]

    results, codes = _spawn_barrier_workers(
        paths=paths, env_map=env_map, worker_specs=specs, timeout_seconds=120.0
    )
    assert all(c == 0 for c in codes), f"Contention worker failure: {results}"

    dup_results = [r for r in results if r.get("request_id") == "req-contention-dup"]
    uniq_results = [
        r for r in results if str(r.get("request_id", "")).startswith("req-contention-uniq-")
    ]

    assert sorted(r["status_code"] for r in dup_results) == [200, 409, 409, 409]
    assert all(r["status_code"] == 200 for r in uniq_results)

    sync_starts = [m for m in _read_markers(paths["marker_file"]) if m["event"] == "sync_started"]
    assert len(sync_starts) == 5  # 1 winner for dup + 4 unique

    # Every line in tenant audit JSONL must parse cleanly with zero torn/interleaved writes
    all_records = _read_all_tenant_jsonl(paths["audit_dir"], "org_mw")
    assert len(all_records) == (5 * 2) + (2 * 40)

    repo = AuditLogRepository(root_dir=paths["audit_dir"])
    for req_id in ["req-contention-dup"] + [f"req-contention-uniq-{i}" for i in range(4)]:
        entries = repo.find_by_request_id("org_mw", req_id, "MONITORING_SYNC_LIVE")
        assert [e.status for e in reversed(entries)] == ["REQUESTED", "SUCCEEDED"]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--worker", required=True, help="Path to worker config JSON")
    args = parser.parse_args()
    raise SystemExit(_run_worker_process(Path(args.worker)))
