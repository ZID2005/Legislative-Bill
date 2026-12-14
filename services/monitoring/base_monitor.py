"""
services/monitoring/base_monitor.py
=====================================
Abstract base class for legislative source monitors.

Each monitor wraps a specific legislative source (Central or State) and
exposes a consistent `check_for_updates()` interface. Built-in retry logic
with exponential backoff ensures transient failures are handled gracefully,
while strict TLS verification failures fail closed immediately without
downgrading or retrying with certificate verification disabled.

Task 8.11    — Live Legislative Monitoring & Automatic Update Scheduler.
Task 1.19.1  — Operational telemetry (live_check_performed, retries_used, tls_degraded).
Task 1.20B-A — Strict TLS fail-closed & 5-stage truthful sync telemetry (C-1 / C-4).
"""

from __future__ import annotations

import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Optional

from config.logging_config import get_logger
from schemas.monitoring import ChangeEvent, ChangeEventType
from services.monitoring.tls_policy import (
    ConnectorFailureCategory,
    ConnectorFetchError,
    StrictTLSVerificationError,
    StructuredConnectorError,
)

logger = get_logger(__name__)


@dataclass
class MonitorResult:
    """
    Result returned by a monitor after checking a single source.

    Contains all change events detected, plus source-level operational and
    stage-by-stage verification telemetry.
    """

    source_id: str
    success: bool
    events: list[ChangeEvent] = field(default_factory=list)
    new_bills: int = 0
    changed_bills: int = 0
    document_changes: int = 0
    bills_checked: int = 0
    error: Optional[str] = None
    checked_at: str = field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )
    duration_seconds: float = 0.0
    # Task 1.19.1 operational truth fields
    live_check_performed: bool = False
    check_mode: str = "self_check"  # "live" | "injected" | "self_check"
    retries_used: int = 0
    tls_degraded: bool = False
    # Task 1.20B-A (C-1 / C-4) explicit pipeline stage fields
    connection_attempted: bool = False
    endpoint_reachable: bool = False
    tls_verified: Optional[bool] = None
    content_retrieved: bool = False
    content_extracted: bool = False
    records_validated: bool = False
    sync_completed: bool = False
    empty_result_verified: bool = False
    extraction_status: Optional[str] = None
    connector_error: Optional[dict[str, Any]] = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "source_id": self.source_id,
            "success": self.success,
            "new_bills": self.new_bills,
            "changed_bills": self.changed_bills,
            "document_changes": self.document_changes,
            "bills_checked": self.bills_checked,
            "error": self.error,
            "checked_at": self.checked_at,
            "duration_seconds": self.duration_seconds,
            "events_count": len(self.events),
            "live_check_performed": self.live_check_performed,
            "check_mode": self.check_mode,
            "retries_used": self.retries_used,
            "tls_degraded": self.tls_degraded,
            "connection_attempted": self.connection_attempted,
            "endpoint_reachable": self.endpoint_reachable,
            "tls_verified": self.tls_verified,
            "content_retrieved": self.content_retrieved,
            "content_extracted": self.content_extracted,
            "records_validated": self.records_validated,
            "sync_completed": self.sync_completed,
            "empty_result_verified": self.empty_result_verified,
            "extraction_status": self.extraction_status,
            "connector_error": self.connector_error,
        }


class BaseMonitor(ABC):
    """
    Abstract base for all legislative source monitors.
    """

    def __init__(
        self,
        source_id: str,
        max_retries: int = 3,
        retry_delay_seconds: float = 2.0,
        timeout_seconds: int = 60,
    ) -> None:
        self.source_id = source_id
        self.max_retries = max_retries
        self.retry_delay_seconds = retry_delay_seconds
        self.timeout_seconds = timeout_seconds
        # Subclasses update these during _do_check()
        self._last_bills_checked: int = 0
        self._last_live_check_performed: bool = False
        self._last_check_mode: str = "self_check"
        self._last_tls_degraded: bool = False
        self._last_connection_attempted: bool = False
        self._last_endpoint_reachable: bool = False
        self._last_tls_verified: Optional[bool] = None
        self._last_content_retrieved: bool = False
        self._last_content_extracted: bool = False
        self._last_records_validated: bool = False
        self._last_sync_completed: bool = False
        self._last_empty_result_verified: bool = False
        self._last_extraction_status: Optional[str] = None
        self._last_connector_error: Optional[dict[str, Any]] = None

    def _reset_attempt_telemetry(self) -> None:
        self._last_bills_checked = 0
        self._last_live_check_performed = False
        self._last_check_mode = "self_check"
        self._last_tls_degraded = False
        self._last_connection_attempted = False
        self._last_endpoint_reachable = False
        self._last_tls_verified = None
        self._last_content_retrieved = False
        self._last_content_extracted = False
        self._last_records_validated = False
        self._last_sync_completed = False
        self._last_empty_result_verified = False
        self._last_extraction_status = None
        self._last_connector_error = None

    def _apply_fetch_result_telemetry(self, fetch_res: Any) -> None:
        """Copy verified stage telemetry from a LiveFetchResult."""
        self._last_tls_degraded = bool(getattr(fetch_res, "tls_degraded", False))
        self._last_connection_attempted = bool(getattr(fetch_res, "connection_attempted", True))
        self._last_endpoint_reachable = bool(getattr(fetch_res, "endpoint_reachable", False))
        self._last_tls_verified = getattr(fetch_res, "tls_verified", None)
        self._last_content_retrieved = bool(getattr(fetch_res, "content_retrieved", False))
        self._last_content_extracted = bool(getattr(fetch_res, "content_extracted", False))
        self._last_records_validated = bool(getattr(fetch_res, "records_validated", False))
        self._last_sync_completed = bool(getattr(fetch_res, "sync_completed", False))
        self._last_empty_result_verified = bool(getattr(fetch_res, "empty_result_verified", False))
        self._last_extraction_status = getattr(fetch_res, "extraction_status", None)
        self._last_connector_error = getattr(fetch_res, "connector_error", None)

    @abstractmethod
    def _do_check(self) -> list[ChangeEvent]:
        """Perform the actual source check and return detected change events."""
        raise NotImplementedError

    def check_for_updates(self) -> MonitorResult:
        """
        Public interface: check this source for legislative updates.

        Implements retry logic for transient failures while failing closed
        immediately on non-retryable TLS certificate verification failures.
        """
        start_time = time.monotonic()
        last_error: Optional[str] = None
        last_structured_error: Optional[dict[str, Any]] = None
        attempt = 0

        while attempt <= self.max_retries:
            self._reset_attempt_telemetry()
            try:
                logger.info(
                    "Checking source %s (attempt %d/%d)",
                    self.source_id,
                    attempt + 1,
                    self.max_retries + 1,
                )
                events = self._do_check()
                duration = time.monotonic() - start_time

                new_bills = sum(
                    1 for e in events if e.event_type == ChangeEventType.NEW_BILL
                )
                changed_bills = sum(
                    1
                    for e in events
                    if e.event_type
                    in (
                        ChangeEventType.STATUS_CHANGED,
                        ChangeEventType.METADATA_CHANGED,
                        ChangeEventType.DATE_CHANGED,
                    )
                )
                doc_changes = sum(
                    1
                    for e in events
                    if e.event_type == ChangeEventType.DOCUMENT_CHANGED
                )

                logger.info(
                    "Source %s [%s]: %d checked, %d new, %d changed, %d doc changes, sync_completed=%s in %.2fs",
                    self.source_id,
                    self._last_check_mode,
                    self._last_bills_checked,
                    new_bills,
                    changed_bills,
                    doc_changes,
                    self._last_sync_completed,
                    duration,
                )

                # For live checks where extraction failed (e.g. SPA probe),
                # preserve truthful stage flags and surface connector_error.
                non_sync_error: Optional[str] = None
                if self._last_live_check_performed and not self._last_sync_completed:
                    if isinstance(self._last_connector_error, dict):
                        non_sync_error = self._last_connector_error.get("message")

                return MonitorResult(
                    source_id=self.source_id,
                    success=True,
                    events=events,
                    new_bills=new_bills,
                    changed_bills=changed_bills,
                    document_changes=doc_changes,
                    bills_checked=self._last_bills_checked,
                    error=non_sync_error,
                    duration_seconds=duration,
                    live_check_performed=self._last_live_check_performed,
                    check_mode=self._last_check_mode,
                    retries_used=attempt,
                    tls_degraded=self._last_tls_degraded,
                    connection_attempted=self._last_connection_attempted,
                    endpoint_reachable=self._last_endpoint_reachable,
                    tls_verified=self._last_tls_verified,
                    content_retrieved=self._last_content_retrieved,
                    content_extracted=self._last_content_extracted,
                    records_validated=self._last_records_validated,
                    sync_completed=self._last_sync_completed,
                    empty_result_verified=self._last_empty_result_verified,
                    extraction_status=self._last_extraction_status,
                    connector_error=self._last_connector_error,
                )

            except ConnectorFetchError as exc:
                last_error = str(exc)
                err_dict = exc.structured_error.to_dict()
                stage = err_dict.get("stage_telemetry") or {}
                self._last_connection_attempted = bool(stage.get("connection_attempted", True))
                self._last_endpoint_reachable = bool(stage.get("endpoint_reachable", False))
                self._last_tls_verified = stage.get("tls_verified", False)
                self._last_content_retrieved = bool(stage.get("content_retrieved", False))
                self._last_content_extracted = bool(stage.get("content_extracted", False))
                self._last_records_validated = bool(stage.get("records_validated", False))
                self._last_sync_completed = False
                if isinstance(exc, StrictTLSVerificationError):
                    self._last_tls_verified = False

                attempt += 1
                err_dict["retry_info"] = {
                    "attempts": attempt,
                    "max_retries": self.max_retries,
                    "retries_used": max(0, attempt - 1),
                    "retryable": not exc.non_retryable,
                    "retried_with_unverified_tls": False,
                }
                last_structured_error = err_dict
                self._last_connector_error = err_dict

                if exc.non_retryable or attempt > self.max_retries:
                    logger.error(
                        "Source %s failed (%s, non_retryable=%s, attempts=%d): %s",
                        self.source_id,
                        err_dict.get("failure_category"),
                        exc.non_retryable,
                        attempt,
                        exc,
                    )
                    break

                delay = self.retry_delay_seconds * (2 ** (attempt - 1))
                logger.warning(
                    "Source %s failed (attempt %d): %s — retrying in %.1fs",
                    self.source_id,
                    attempt,
                    exc,
                    delay,
                )
                time.sleep(delay)

            except Exception as exc:
                last_error = str(exc)
                attempt += 1
                last_structured_error = StructuredConnectorError(
                    source_id=self.source_id,
                    failure_category=ConnectorFailureCategory.NETWORK_UNREACHABLE
                    if isinstance(exc, (ConnectionError, TimeoutError, OSError))
                    else ConnectorFailureCategory.CONTENT_EXTRACTION_FAILED,
                    attempted_endpoint=self.source_id,
                    message=last_error,
                    certificate_verification_result={
                        "verified": bool(self._last_tls_verified),
                        "strict_tls_enforced": True,
                        "fallback_attempted": False,
                    },
                    retry_info={
                        "attempts": attempt,
                        "max_retries": self.max_retries,
                        "retries_used": max(0, attempt - 1),
                        "retryable": True,
                        "retried_with_unverified_tls": False,
                    },
                    stage_telemetry={
                        "connection_attempted": True,
                        "endpoint_reachable": self._last_endpoint_reachable,
                        "tls_verified": bool(self._last_tls_verified),
                        "content_retrieved": self._last_content_retrieved,
                        "content_extracted": False,
                        "records_validated": False,
                        "sync_completed": False,
                    },
                ).to_dict()
                self._last_connector_error = last_structured_error

                if attempt <= self.max_retries:
                    delay = self.retry_delay_seconds * (2 ** (attempt - 1))
                    logger.warning(
                        "Source %s failed (attempt %d): %s — retrying in %.1fs",
                        self.source_id,
                        attempt,
                        exc,
                        delay,
                    )
                    time.sleep(delay)
                else:
                    logger.error(
                        "Source %s failed after %d attempts: %s",
                        self.source_id,
                        self.max_retries + 1,
                        exc,
                    )

        duration = time.monotonic() - start_time
        error_event = ChangeEvent(
            bill_id="",
            source_id=self.source_id,
            event_type=ChangeEventType.ERROR,
            error_message=last_error,
        )
        return MonitorResult(
            source_id=self.source_id,
            success=False,
            events=[error_event],
            error=last_error,
            duration_seconds=duration,
            live_check_performed=self._last_live_check_performed,
            check_mode=self._last_check_mode,
            retries_used=max(0, attempt - 1),
            tls_degraded=self._last_tls_degraded,
            connection_attempted=self._last_connection_attempted or self._last_live_check_performed,
            endpoint_reachable=self._last_endpoint_reachable,
            tls_verified=self._last_tls_verified,
            content_retrieved=self._last_content_retrieved,
            content_extracted=False,
            records_validated=False,
            sync_completed=False,
            empty_result_verified=False,
            extraction_status="EXTRACTION_FAILED",
            connector_error=last_structured_error,
        )
