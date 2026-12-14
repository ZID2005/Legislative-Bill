"""
storage/audit_log_repository.py
===============================
Repository for persisting and querying tenant audit logs (Task 8.19).

Enforces:
1. Append-only JSONL files partitioned by tenant and date:
   storage/audit/{tenant_id}/audit_{YYYY-MM-DD}.jsonl
2. Deterministic tenant isolation — Tenant A cannot read Tenant B audit trails.
3. Fast retrieval with filtering by user, action, and resource.
"""

from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timezone
import errno
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
import threading
import time
from typing import Any, Iterator, Optional

if os.name == "nt":
    import msvcrt
else:  # pragma: no cover
    import fcntl

from config.logging_config import get_logger
from config.settings import settings
from schemas.audit_log import (
    AUDIT_LIFECYCLE_FAILED,
    AUDIT_LIFECYCLE_REQUESTED,
    AUDIT_LIFECYCLE_SUCCEEDED,
    AuditLogEntry,
)
from utils.file_utils import ensure_dir

logger = get_logger(__name__)

_SAFE_TENANT_DIR_RE = re.compile(r"^[A-Za-z0-9_.-]{1,128}$")
_LOCK_REGISTRY_GUARD = threading.Lock()
_THREAD_LOCKS: dict[str, threading.RLock] = {}
_LOCK_DEPTHS: dict[str, int] = {}

RESERVATION_STATE_RESERVED = "RESERVED"
RESERVATION_STATE_REQUESTED = "REQUESTED"
RESERVATION_STATE_SUCCEEDED = "SUCCEEDED"
RESERVATION_STATE_FAILED = "FAILED"
RESERVATION_STATE_AUDIT_FAILED = "AUDIT_PERSISTENCE_FAILED"
RESERVATION_STATE_ALREADY_RECORDED = "ALREADY_RECORDED"
RESERVATION_STATE_RECONCILED_FAILED = "RECONCILED_FAILED"


class DuplicateCorrelationError(Exception):
    """
    Raised when a tenant/action/request_id reservation has already been claimed
    by another thread, worker process, or prior recorded attempt.
    """

    def __init__(
        self,
        *,
        tenant_id: str,
        request_id: str,
        action: str,
        initial_audit_id: Optional[str] = None,
        reservation_state: str = RESERVATION_STATE_RESERVED,
        details: Optional[dict[str, Any]] = None,
    ) -> None:
        self.tenant_id = tenant_id
        self.request_id = request_id
        self.action = action
        self.initial_audit_id = initial_audit_id
        self.reservation_state = reservation_state
        self.details = details or {}
        super().__init__(
            f"Correlation ID {request_id!r} for tenant={tenant_id!r} action={action!r} "
            f"is already reserved or recorded (state={reservation_state})."
        )


def _get_shared_thread_lock(lock_key: str) -> threading.RLock:
    with _LOCK_REGISTRY_GUARD:
        lock = _THREAD_LOCKS.get(lock_key)
        if lock is None:
            lock = threading.RLock()
            _THREAD_LOCKS[lock_key] = lock
        return lock


_RETRYABLE_LOCK_ERRNOS: frozenset[int] = frozenset(
    code
    for code in (
        errno.EACCES,
        errno.EAGAIN,
        getattr(errno, "EWOULDBLOCK", errno.EAGAIN),
        errno.EDEADLK,
        getattr(errno, "EDEADLOCK", errno.EDEADLK),
    )
    if isinstance(code, int)
)


def _is_retryable_lock_contention(exc: OSError) -> bool:
    """Return True only when an OSError represents transient lock contention."""
    if isinstance(exc, (BlockingIOError, PermissionError)):
        return True
    return exc.errno in _RETRYABLE_LOCK_ERRNOS


def _acquire_os_file_lock(fd: int, *, timeout_seconds: float = 30.0) -> None:
    """
    Acquire an exclusive advisory cross-process file lock on byte 0.
    Retries only transient contention errors; immediately raises fatal or
    unsupported-filesystem errors (e.g., EBADF, ENOLCK, EOPNOTSUPP, ENOSPC).
    """
    deadline = time.monotonic() + timeout_seconds
    while True:
        try:
            if os.name == "nt":
                os.lseek(fd, 0, os.SEEK_SET)
                msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
            else:  # pragma: no cover
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return
        except OSError as exc:
            if not _is_retryable_lock_contention(exc):
                raise
            if time.monotonic() >= deadline:
                raise TimeoutError(
                    "Timed out waiting for cross-process audit lock."
                ) from exc
            time.sleep(0.005)


def _release_os_file_lock(fd: int) -> None:
    """Release the cross-process file lock on byte 0."""
    try:
        if os.name == "nt":
            os.lseek(fd, 0, os.SEEK_SET)
            msvcrt.locking(fd, msvcrt.LK_UNLCK, 1)
        else:  # pragma: no cover
            fcntl.flock(fd, fcntl.LOCK_UN)
    except OSError as exc:
        logger.debug("Audit OS lock release warning: %s", exc)


def _atomic_write_json_file(dest: Path, payload: dict[str, Any]) -> None:
    """Write JSON atomically via temp file + fsync + os.replace."""
    ensure_dir(dest.parent)
    fd, tmp_name = tempfile.mkstemp(
        dir=str(dest.parent),
        prefix=f".{dest.stem}_",
        suffix=".tmp",
    )
    tmp_path = Path(tmp_name)
    try:
        data = (json.dumps(payload, separators=(",", ":")) + "\n").encode("utf-8")
        with os.fdopen(fd, "wb") as fh:
            fh.write(data)
            fh.flush()
            os.fsync(fh.fileno())
        last_err: Optional[OSError] = None
        for _ in range(10):
            try:
                os.replace(str(tmp_path), str(dest))
                return
            except PermissionError as exc:
                last_err = exc
                time.sleep(0.005)
        if last_err is not None:
            raise last_err
    except Exception:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass
        raise


def _read_reservation_file(path: Path) -> dict[str, Any]:
    """Best-effort read of reservation metadata; tolerates 0-byte or crashed writes."""
    try:
        raw = path.read_text(encoding="utf-8").strip()
        if not raw:
            return {"reservation_state": RESERVATION_STATE_RESERVED}
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            return parsed
    except (OSError, json.JSONDecodeError):
        pass
    return {"reservation_state": RESERVATION_STATE_RESERVED}


def _get_default_audit_dir() -> Path:
    root = settings.AUDIT_DIR
    ensure_dir(root)
    return root


class AuditLogRepository:
    """
    Append-only repository for security and administrative audit events.
    """

    def __init__(self, root_dir: Optional[Path] = None) -> None:
        self._root_dir = root_dir or _get_default_audit_dir()
        ensure_dir(self._root_dir)
        self._root_key = str(self._root_dir.resolve())
        self._write_lock = _get_shared_thread_lock(self._root_key)

    def _validate_safe_tenant_id(self, tenant_id: str) -> str:
        """Validate tenant identifier against path traversal and unsafe characters."""
        clean = (tenant_id or "").strip()
        if not clean or clean in {".", ".."} or not _SAFE_TENANT_DIR_RE.match(clean):
            raise ValueError(f"Unsafe or invalid tenant_id for audit partitioning: {tenant_id!r}")
        root_resolved = self._root_dir.resolve()
        candidate = (root_resolved / clean).resolve()
        if candidate.parent != root_resolved:
            raise ValueError(f"Unsafe tenant_id path traversal attempt: {tenant_id!r}")
        return clean

    def _tenant_audit_dir(self, tenant_id: str) -> Path:
        safe_tenant = self._validate_safe_tenant_id(tenant_id)
        tdir = self._root_dir / safe_tenant
        ensure_dir(tdir)
        return tdir

    @contextmanager
    def _cross_process_lock(self, tenant_id: str) -> Iterator[None]:
        """Serialize both intra-process threads and multi-worker OS processes per tenant."""
        safe_tenant = self._validate_safe_tenant_id(tenant_id)
        lock_key = f"{self._root_key}:{safe_tenant}"
        tlock = _get_shared_thread_lock(lock_key)

        with tlock:
            depth = _LOCK_DEPTHS.get(lock_key, 0)
            if depth > 0:
                _LOCK_DEPTHS[lock_key] = depth + 1
                try:
                    yield
                finally:
                    _LOCK_DEPTHS[lock_key] = depth
                return

            tdir = self._tenant_audit_dir(safe_tenant)
            lock_file = tdir / ".audit.lock"
            fd = os.open(str(lock_file), os.O_CREAT | os.O_RDWR, 0o600)
            try:
                _acquire_os_file_lock(fd, timeout_seconds=30.0)
                _LOCK_DEPTHS[lock_key] = 1
                try:
                    yield
                finally:
                    _LOCK_DEPTHS[lock_key] = 0
                    _release_os_file_lock(fd)
            finally:
                os.close(fd)

    def _reservation_path(self, tenant_id: str, action: str, request_id: str) -> Path:
        tdir = self._tenant_audit_dir(tenant_id)
        res_dir = tdir / "_reservations"
        ensure_dir(res_dir)
        digest = hashlib.sha256(
            f"{tenant_id}\0{action}\0{request_id}".encode("utf-8")
        ).hexdigest()
        return res_dir / f"{digest}.json"

    def log(self, entry: AuditLogEntry) -> AuditLogEntry:
        """Append an audit log entry deterministically with flush and fsync durability."""
        entry.validate()
        with self._cross_process_lock(entry.tenant_id):
            tdir = self._tenant_audit_dir(entry.tenant_id)
            date_str = entry.timestamp[:10]  # YYYY-MM-DD
            log_file = tdir / f"audit_{date_str}.jsonl"
            serialized = json.dumps(entry.to_dict()) + "\n"

            with open(log_file, "a", encoding="utf-8") as f:
                f.write(serialized)
                f.flush()
                os.fsync(f.fileno())

        logger.debug(
            "Audit event recorded: audit_id=%s action=%s status=%s resource=%s tenant=%s user=%s",
            entry.audit_id,
            entry.action,
            entry.status,
            entry.resource,
            entry.tenant_id,
            entry.user_id,
        )
        return entry

    def reserve_and_log(self, entry: AuditLogEntry) -> AuditLogEntry:
        """
        Atomically claim a cross-process correlation reservation via O_CREAT | O_EXCL
        and durably persist + verify the pre-execution audit entry.

        Guarantees that across threads and OS processes, at most one worker can
        claim a given (tenant_id, action, request_id). Reservations persist across
        worker crashes so incomplete or interrupted attempts never silently unlock
        duplicate execution.
        """
        entry.validate()
        if not entry.request_id or not entry.request_id.strip():
            raise ValueError("request_id cannot be blank for atomic correlation reservation")

        res_path = self._reservation_path(entry.tenant_id, entry.action, entry.request_id)
        base_meta = {
            "audit_id": entry.audit_id,
            "tenant_id": entry.tenant_id,
            "user_id": entry.user_id,
            "action": entry.action,
            "request_id": entry.request_id,
            "pid": os.getpid(),
            "reservation_state": RESERVATION_STATE_RESERVED,
            "reserved_at": datetime.now(timezone.utc).isoformat(),
        }

        try:
            fd = os.open(str(res_path), os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        except FileExistsError as exc:
            existing = _read_reservation_file(res_path)
            raise DuplicateCorrelationError(
                tenant_id=entry.tenant_id,
                request_id=entry.request_id,
                action=entry.action,
                initial_audit_id=existing.get("audit_id") or entry.audit_id,
                reservation_state=str(existing.get("reservation_state") or RESERVATION_STATE_RESERVED),
                details=existing,
            ) from exc

        try:
            raw_meta = (json.dumps(base_meta, separators=(",", ":")) + "\n").encode("utf-8")
            written = 0
            while written < len(raw_meta):
                written += os.write(fd, raw_meta[written:])
            os.fsync(fd)
        finally:
            os.close(fd)

        try:
            with self._cross_process_lock(entry.tenant_id):
                prior_entries = self.find_by_request_id(
                    tenant_id=entry.tenant_id,
                    request_id=entry.request_id,
                    action=entry.action,
                )
                has_prior = any(
                    e.audit_id == entry.audit_id
                    or e.details.get("lifecycle_state")
                    in {
                        AUDIT_LIFECYCLE_REQUESTED,
                        AUDIT_LIFECYCLE_SUCCEEDED,
                        AUDIT_LIFECYCLE_FAILED,
                    }
                    for e in prior_entries
                )
                if has_prior:
                    prior_audit_id = prior_entries[-1].audit_id if prior_entries else entry.audit_id
                    try:
                        _atomic_write_json_file(
                            res_path,
                            {
                                **base_meta,
                                "audit_id": prior_audit_id,
                                "reservation_state": RESERVATION_STATE_ALREADY_RECORDED,
                            },
                        )
                    except OSError:
                        pass
                    raise DuplicateCorrelationError(
                        tenant_id=entry.tenant_id,
                        request_id=entry.request_id,
                        action=entry.action,
                        initial_audit_id=prior_audit_id,
                        reservation_state=RESERVATION_STATE_ALREADY_RECORDED,
                    )

                persisted = self.log(entry)
                if not isinstance(persisted, AuditLogEntry) or persisted.audit_id != entry.audit_id:
                    raise RuntimeError(
                        "Audit repository did not confirm AuditLogEntry persistence."
                    )
                if not self.verify_entry_persisted(
                    entry.tenant_id, entry.audit_id, entry.timestamp[:10]
                ):
                    raise OSError(
                        "Audit record failed read-after-write durability verification."
                    )
        except DuplicateCorrelationError:
            raise
        except Exception:
            try:
                _atomic_write_json_file(
                    res_path,
                    {
                        **base_meta,
                        "reservation_state": RESERVATION_STATE_AUDIT_FAILED,
                        "updated_at": datetime.now(timezone.utc).isoformat(),
                    },
                )
            except OSError:
                pass
            raise

        _atomic_write_json_file(
            res_path,
            {
                **base_meta,
                "reservation_state": RESERVATION_STATE_REQUESTED,
                "requested_persisted_at": datetime.now(timezone.utc).isoformat(),
            },
        )
        return persisted

    def mark_reservation_outcome(
        self,
        tenant_id: str,
        action: str,
        request_id: str,
        *,
        state: str,
        outcome_audit_id: str,
        run_id: Optional[str] = None,
    ) -> None:
        """Update reservation metadata with final lifecycle state after audit confirmation."""
        if not request_id or not request_id.strip():
            return
        try:
            res_path = self._reservation_path(tenant_id, action, request_id)
            if not res_path.exists():
                return
            current = _read_reservation_file(res_path)
            current.update(
                {
                    "reservation_state": state,
                    "outcome_audit_id": outcome_audit_id,
                    "run_id": run_id,
                    "completed_at": datetime.now(timezone.utc).isoformat(),
                }
            )
            _atomic_write_json_file(res_path, current)
        except OSError as exc:
            logger.debug("Non-fatal reservation metadata outcome update skipped: %s", exc)

    def inspect_correlation_reservation(
        self,
        tenant_id: str,
        request_id: str,
        action: str = "MONITORING_SYNC_LIVE",
    ) -> Optional[dict[str, Any]]:
        """Inspect reservation marker and durable audit entries for recovery investigation."""
        if not request_id or not request_id.strip():
            return None
        res_path = self._reservation_path(tenant_id, action, request_id)
        entries = self.find_by_request_id(tenant_id, request_id, action=action)
        if not res_path.exists() and not entries:
            return None
        res_meta = _read_reservation_file(res_path) if res_path.exists() else {}
        return {
            "tenant_id": tenant_id,
            "action": action,
            "request_id": request_id,
            "reservation_exists": res_path.exists(),
            "reservation": res_meta,
            "audit_entries": [e.to_dict() for e in entries],
            "has_terminal_outcome": any(
                e.status in {AUDIT_LIFECYCLE_SUCCEEDED, AUDIT_LIFECYCLE_FAILED}
                for e in entries
            ),
        }

    def reconcile_incomplete_reservation(
        self,
        tenant_id: str,
        request_id: str,
        *,
        reconciled_by: str,
        reason: str,
        action: str = "MONITORING_SYNC_LIVE",
    ) -> AuditLogEntry:
        """
        Explicitly close an incomplete RESERVED or REQUESTED attempt as FAILED
        without freeing the correlation ID for automatic re-execution.
        """
        if not reconciled_by or not reconciled_by.strip():
            raise ValueError("reconciled_by is required")
        if not reason or not reason.strip():
            raise ValueError("reason is required")

        with self._cross_process_lock(tenant_id):
            res_path = self._reservation_path(tenant_id, action, request_id)
            entries = self.find_by_request_id(tenant_id, request_id, action=action)
            if not res_path.exists() and not entries:
                raise ValueError(
                    f"No reservation or audit record exists for request_id={request_id!r}"
                )
            rec_audit_id = (
                f"aud_sync_rec_"
                f"{hashlib.sha256(f'{tenant_id}:{request_id}:RECONCILED'.encode('utf-8')).hexdigest()[:16]}"
            )
            non_reconcile_terminal = [
                e
                for e in entries
                if e.status in {AUDIT_LIFECYCLE_SUCCEEDED, AUDIT_LIFECYCLE_FAILED}
                and e.audit_id != rec_audit_id
                and e.details.get("result_category") != "SYNC_RECONCILED_INCOMPLETE"
            ]
            if non_reconcile_terminal:
                raise ValueError(
                    f"Correlation ID {request_id!r} already has a terminal outcome."
                )

            res_meta = _read_reservation_file(res_path) if res_path.exists() else {}
            existing_rec = next(
                (
                    e
                    for e in entries
                    if e.audit_id == rec_audit_id
                    or e.details.get("result_category") == "SYNC_RECONCILED_INCOMPLETE"
                ),
                None,
            )
            if existing_rec is not None:
                if not self.verify_entry_persisted(
                    tenant_id, existing_rec.audit_id, existing_rec.timestamp[:10]
                ):
                    raise OSError(
                        "Existing reconciliation audit entry failed persistence verification."
                    )
                if (
                    res_meta.get("reservation_state") != RESERVATION_STATE_RECONCILED_FAILED
                    or res_meta.get("outcome_audit_id") != existing_rec.audit_id
                ):
                    _atomic_write_json_file(
                        res_path,
                        {
                            **res_meta,
                            "audit_id": existing_rec.details.get("initial_audit_id")
                            or res_meta.get("audit_id"),
                            "tenant_id": tenant_id,
                            "action": action,
                            "request_id": request_id,
                            "reservation_state": RESERVATION_STATE_RECONCILED_FAILED,
                            "outcome_audit_id": existing_rec.audit_id,
                            "reconciled_by": existing_rec.user_id,
                            "reconciled_at": res_meta.get("reconciled_at")
                            or datetime.now(timezone.utc).isoformat(),
                        },
                    )
                return existing_rec

            non_rec_entries = [e for e in entries if e.audit_id != rec_audit_id]
            initial_audit_id = (
                non_rec_entries[-1].audit_id
                if non_rec_entries
                else res_meta.get("audit_id")
                or (
                    f"aud_sync_req_"
                    f"{hashlib.sha256(f'{tenant_id}:{request_id}'.encode('utf-8')).hexdigest()[:16]}"
                )
            )
            rec_entry = AuditLogEntry(
                audit_id=rec_audit_id,
                tenant_id=tenant_id,
                user_id=reconciled_by.strip(),
                action=action,
                resource="monitoring_sync_live",
                resource_id=request_id,
                status=AUDIT_LIFECYCLE_FAILED,
                request_id=request_id,
                details={
                    "authz_outcome": "AUTHORIZED",
                    "lifecycle_state": AUDIT_LIFECYCLE_FAILED,
                    "initial_audit_id": initial_audit_id,
                    "result_category": "SYNC_RECONCILED_INCOMPLETE",
                    "failure_category": "WORKER_INTERRUPTED_OR_INCOMPLETE",
                    "reconciled_by": reconciled_by.strip(),
                    "reconciliation_reason": reason.strip()[:256],
                },
            )
            self.log(rec_entry)
            if not self.verify_entry_persisted(
                tenant_id, rec_entry.audit_id, rec_entry.timestamp[:10]
            ):
                raise OSError("Reconciliation audit entry failed persistence verification.")

            _atomic_write_json_file(
                res_path,
                {
                    **res_meta,
                    "audit_id": initial_audit_id,
                    "tenant_id": tenant_id,
                    "action": action,
                    "request_id": request_id,
                    "reservation_state": RESERVATION_STATE_RECONCILED_FAILED,
                    "outcome_audit_id": rec_audit_id,
                    "reconciled_by": reconciled_by.strip(),
                    "reconciled_at": datetime.now(timezone.utc).isoformat(),
                },
            )
            return rec_entry

    def verify_entry_persisted(
        self,
        tenant_id: str,
        audit_id: str,
        date_str: Optional[str] = None,
    ) -> bool:
        """
        Confirm via read-after-write inspection that an audit record with ``audit_id``
        is durably readable and parseable from disk.
        """
        if not audit_id or not audit_id.strip():
            return False
        safe_tenant = self._validate_safe_tenant_id(tenant_id)
        with self._cross_process_lock(safe_tenant):
            tdir = self._root_dir / safe_tenant
            if not tdir.is_dir():
                return False

            if date_str:
                candidates = [tdir / f"audit_{date_str}.jsonl"]
            else:
                candidates = sorted(tdir.glob("audit_*.jsonl"), reverse=True)

            for fpath in candidates:
                if not fpath.is_file():
                    continue
                with open(fpath, "r", encoding="utf-8") as fh:
                    lines = fh.readlines()
                for line in reversed(lines):
                    raw = line.strip()
                    if not raw:
                        continue
                    data = json.loads(raw)
                    if data.get("audit_id") == audit_id:
                        return True
        return False

    def find_by_request_id(
        self,
        tenant_id: str,
        request_id: str,
        action: Optional[str] = None,
    ) -> list[AuditLogEntry]:
        """
        Return all persisted audit entries for ``tenant_id`` matching ``request_id``
        (and optional ``action``) in reverse chronological order.
        Propagates I/O and JSON errors rather than silently swallowing them so
        callers enforcing mandatory audit integrity detect corrupted/unavailable storage.
        """
        if not request_id or not request_id.strip():
            return []
        safe_tenant = self._validate_safe_tenant_id(tenant_id)
        with self._cross_process_lock(safe_tenant):
            tdir = self._root_dir / safe_tenant
            if not tdir.is_dir():
                return []

            files = sorted(tdir.glob("audit_*.jsonl"), reverse=True)
            matches: list[AuditLogEntry] = []
            for fpath in files:
                with open(fpath, "r", encoding="utf-8") as fh:
                    lines = fh.readlines()
                for line in reversed(lines):
                    raw = line.strip()
                    if not raw:
                        continue
                    data = json.loads(raw)
                    if data.get("request_id") != request_id:
                        continue
                    if action and data.get("action") != action:
                        continue
                    matches.append(AuditLogEntry.from_dict(data))
        return matches

    def list_entries(
        self,
        tenant_id: str,
        user_id: Optional[str] = None,
        action: Optional[str] = None,
        resource: Optional[str] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> list[AuditLogEntry]:
        """
        Query audit entries for a tenant in reverse chronological order.
        Strictly enforces tenant scoping.
        """
        safe_tenant = self._validate_safe_tenant_id(tenant_id)
        with self._cross_process_lock(safe_tenant):
            tdir = self._root_dir / safe_tenant
            if not tdir.is_dir():
                return []

            files = sorted(tdir.glob("audit_*.jsonl"), reverse=True)
            entries: list[AuditLogEntry] = []

            for fpath in files:
                try:
                    with open(fpath, "r", encoding="utf-8") as fh:
                        lines = fh.readlines()
                        for line in reversed(lines):
                            if not line.strip():
                                continue
                            data = json.loads(line)
                            if user_id and data.get("user_id") != user_id:
                                continue
                            if action and data.get("action") != action:
                                continue
                            if resource and data.get("resource") != resource:
                                continue
                            entries.append(AuditLogEntry.from_dict(data))
                            if len(entries) >= offset + limit:
                                break
                except Exception as e:
                    logger.error("Error reading audit file %s: %s", fpath, e)

                if len(entries) >= offset + limit:
                    break

        return entries[offset : offset + limit]
