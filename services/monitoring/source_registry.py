"""
services/monitoring/source_registry.py
======================================
Unified Monitoring Source Registry for the Legislative Monitoring system.

Loads and manages monitoring sources from config/monitoring_sources.json.
Provides filtering by jurisdiction, state, and enabled status, plus
evidence-based operational health classification:
  LIVE | DELAYED | DEGRADED | OFFLINE | UNVERIFIED

CRITICAL INTEGRITY RULES (Task 1.19.1 & Task 1.20B-A C-1/C-4):
1. ``last_live_success_at`` / ``last_verified_sync_at`` ONLY advance when a
   strict-TLS verified live synchronization actually completes content
   retrieval AND content extraction (either discovering validated records OR
   an explicitly verified zero-new-record check).
2. Empty SPA probes (``content_extracted=False``), TLS certificate failures
   (``tls_verified=False``), extraction failures, and offline ``self_check``
   runs NEVER advance ``last_live_success_at`` or manufacture ``LIVE`` status.
3. Separate event timestamps are maintained and historical timestamps are
   NEVER overwritten when a new attempt fails:
     - last_attempted_at
     - last_connected_at
     - last_content_retrieved_at
     - last_extracted_at
     - last_verified_sync_at (mirrored in last_live_success_at)
4. Offline ``self_check`` runs NEVER erase persisted live TLS or error state.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from config.logging_config import get_logger
from schemas.monitoring import MonitoringSource, OperationalSourceStatus, SourceStatus
from utils.file_utils import ensure_dir, save_json

logger = get_logger(__name__)

_DEFAULT_CONFIG_PATH = (
    Path(__file__).resolve().parent.parent.parent / "config" / "monitoring_sources.json"
)
_DEFAULT_REGISTRY_SAVE_PATH = (
    Path(__file__).resolve().parent.parent.parent
    / "storage"
    / "monitoring"
    / "source_registry_state.json"
)


def _parse_iso(ts: Optional[str]) -> Optional[datetime]:
    if not ts:
        return None
    try:
        dt = datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return None


def classify_operational_health(
    source: MonitoringSource,
    now: Optional[datetime] = None,
) -> tuple[str, str]:
    """
    Classify a MonitoringSource into the evidence-backed operational model.

    Returns ``(operational_status, explanation)``:
      - LIVE       : verified sync (strict TLS + content retrieved + extracted)
                     succeeded within ``effective_freshness_threshold_hours()``.
      - DELAYED    : last verified sync is older than freshness_threshold_hours.
      - DEGRADED   : source is reachable, but extraction, validation, or
                     verification is incomplete/unreliable (e.g. SPA probe
                     extracting 0 records, TLS degradation, or failure after
                     a prior verified sync).
      - OFFLINE    : source cannot be reached / failed with no verified sync.
      - UNVERIFIED : authenticity/reliability cannot be established (TLS
                     certificate verification failed with no verified sync,
                     never live-synced, self-check only, disabled, or planned).
    """
    now_dt = now or datetime.now(timezone.utc)
    status = source.status if isinstance(source.status, str) else str(source.status)

    if status in (SourceStatus.NOT_IMPLEMENTED.value, SourceStatus.PLANNED.value):
        return (
            OperationalSourceStatus.UNVERIFIED.value,
            "Source adapter not yet implemented (planned roadmap jurisdiction).",
        )
    if not source.enabled:
        return (
            OperationalSourceStatus.UNVERIFIED.value,
            "Source monitoring is currently disabled.",
        )

    verified_sync_ts = source.last_verified_sync_at or source.last_live_success_at
    live_success_dt = _parse_iso(verified_sync_ts)
    err_dt = _parse_iso(source.last_error_at)
    threshold_hours = source.effective_freshness_threshold_hours()

    conn_err = source.last_connector_error or {}
    failure_cat = str(conn_err.get("failure_category") or "")
    extraction_status = str(source.extraction_status or "")

    # 1. Explicit strict TLS verification failure -> cannot establish authenticity
    if (
        failure_cat == "TLS_CERTIFICATE_VERIFICATION_FAILED"
        or source.tls_verified is False
    ):
        if live_success_dt and (not err_dt or err_dt <= live_success_dt):
            pass
        elif live_success_dt:
            return (
                OperationalSourceStatus.DEGRADED.value,
                "Latest check failed strict TLS certificate verification; sync halted (fail-closed).",
            )
        else:
            return (
                OperationalSourceStatus.UNVERIFIED.value,
                "Strict TLS certificate verification failed; source authenticity cannot be established.",
            )

    # 2. SPA portal / extraction failure (reachable, but legislative records NOT extracted)
    if extraction_status in ("SPA_EXTRACTION_UNAVAILABLE", "EXTRACTION_FAILED"):
        return (
            OperationalSourceStatus.DEGRADED.value,
            (
                "Portal reachable with verified TLS, but client-rendered SPA records could not be extracted "
                "(0 records synchronized)."
                if extraction_status == "SPA_EXTRACTION_UNAVAILABLE"
                else "Portal reachable, but legislative content extraction failed."
            ),
        )

    # 3. Unreachable / connector failure with no verified live sync -> OFFLINE (unavailable)
    if source.last_error and not live_success_dt:
        return (
            OperationalSourceStatus.OFFLINE.value,
            f"Source unavailable / connector check failed: {source.last_error}",
        )

    # 4. Never completed a verified live sync -> UNVERIFIED
    if not live_success_dt:
        if source.source_type == "spa_portal":
            return (
                OperationalSourceStatus.DEGRADED.value,
                "SPA portal has not completed verified legislative record extraction.",
            )
        if source.last_check_mode == "self_check":
            return (
                OperationalSourceStatus.UNVERIFIED.value,
                "Only local self-check recorded; live official-source sync not yet verified.",
            )
        return (
            OperationalSourceStatus.UNVERIFIED.value,
            "No verified live synchronization has been completed for this source.",
        )

    # 5. Error occurred after the last verified sync -> DEGRADED
    if source.last_error and err_dt and err_dt > live_success_dt:
        return (
            OperationalSourceStatus.DEGRADED.value,
            f"Last attempt failed after prior verified sync: {source.last_error}",
        )

    # 6. SPA portals cannot claim LIVE unless extraction actually verified records
    if source.source_type == "spa_portal" and extraction_status not in ("EXTRACTED", "VERIFIED_EMPTY"):
        return (
            OperationalSourceStatus.DEGRADED.value,
            "Portal reachable via client-rendered SPA without verified legislative extraction.",
        )

    # 7. Freshness window evaluated strictly against verified sync timestamp
    age_hours = max(0.0, (now_dt - live_success_dt).total_seconds() / 3600.0)
    if age_hours > threshold_hours:
        return (
            OperationalSourceStatus.DELAYED.value,
            f"Last verified live sync was {age_hours:.1f}h ago (exceeds {threshold_hours}h threshold).",
        )

    # 8. Historical degraded TLS state -> DEGRADED (never LIVE)
    if source.tls_degraded:
        return (
            OperationalSourceStatus.DEGRADED.value,
            "Last sync relied on degraded TLS state; strict verification required for LIVE status.",
        )

    if source.empty_result_verified and source.documents_discovered == 0:
        return (
            OperationalSourceStatus.LIVE.value,
            f"Verified zero-new-record check completed {age_hours:.1f}h ago (within {threshold_hours}h window).",
        )

    return (
        OperationalSourceStatus.LIVE.value,
        f"Verified live sync completed {age_hours:.1f}h ago (within {threshold_hours}h window).",
    )


class MonitoringSourceRegistry:
    """
    Unified registry of all legislative monitoring sources (Central + States).

    Loads from config/monitoring_sources.json and persists runtime state
    to storage/monitoring/source_registry_state.json.
    """

    def __init__(
        self,
        config_path: Optional[Path] = None,
        state_path: Optional[Path] = None,
    ) -> None:
        self._config_path = config_path or _DEFAULT_CONFIG_PATH
        self._state_path = state_path or _DEFAULT_REGISTRY_SAVE_PATH
        self._sources: dict[str, MonitoringSource] = {}
        self._load()

    def _load(self) -> None:
        """Load sources from config, then overlay persisted runtime state."""
        if not self._config_path.is_file():
            logger.warning(
                "Monitoring sources config not found at %s", self._config_path
            )
            return

        try:
            with open(self._config_path, "r", encoding="utf-8") as f:
                raw = json.load(f)
            for item in raw:
                src = MonitoringSource.from_dict(item)
                self._sources[src.source_id] = src
            logger.info(
                "Loaded %d monitoring sources from %s",
                len(self._sources),
                self._config_path,
            )
        except Exception as e:
            logger.error("Failed to load monitoring sources: %s", e)

        self._load_runtime_state()

    def _load_runtime_state(self) -> None:
        """Overlay persisted timestamps, errors, and live operational counters."""
        if not self._state_path.is_file():
            return
        try:
            with open(self._state_path, "r", encoding="utf-8") as f:
                state_data = json.load(f)
            for source_id, state in state_data.items():
                if source_id in self._sources:
                    src = self._sources[source_id]
                    src.last_checked_at = state.get("last_checked_at", src.last_checked_at)
                    src.last_success_at = state.get("last_success_at", src.last_success_at)
                    src.last_error_at = state.get("last_error_at", src.last_error_at)
                    src.last_error = state.get("last_error", src.last_error)
                    src.last_live_checked_at = state.get("last_live_checked_at", src.last_live_checked_at)
                    src.last_live_success_at = state.get("last_live_success_at", src.last_live_success_at)
                    src.documents_discovered = int(state.get("documents_discovered", src.documents_discovered) or 0)
                    src.documents_processed = int(state.get("documents_processed", src.documents_processed) or 0)
                    src.documents_rejected = int(state.get("documents_rejected", src.documents_rejected) or 0)
                    src.documents_quarantined = int(state.get("documents_quarantined", src.documents_quarantined) or 0)
                    src.failed_count = int(state.get("failed_count", src.failed_count) or 0)
                    src.retry_count = int(state.get("retry_count", src.retry_count) or 0)
                    src.last_check_mode = state.get("last_check_mode", src.last_check_mode)
                    src.tls_degraded = bool(state.get("tls_degraded", src.tls_degraded))
                    # Task 1.20B-A stage timestamps & structured error telemetry
                    src.last_attempted_at = state.get("last_attempted_at", src.last_attempted_at)
                    src.last_connected_at = state.get("last_connected_at", src.last_connected_at)
                    src.last_content_retrieved_at = state.get(
                        "last_content_retrieved_at", src.last_content_retrieved_at
                    )
                    src.last_extracted_at = state.get("last_extracted_at", src.last_extracted_at)
                    src.last_verified_sync_at = state.get(
                        "last_verified_sync_at", src.last_verified_sync_at
                    )
                    if "tls_verified" in state:
                        src.tls_verified = state.get("tls_verified")
                    src.extraction_status = state.get("extraction_status", src.extraction_status)
                    src.empty_result_verified = bool(
                        state.get("empty_result_verified", src.empty_result_verified)
                    )
                    src.last_connector_error = state.get(
                        "last_connector_error", src.last_connector_error
                    )
                    if isinstance(state.get("last_stage_telemetry"), dict):
                        src.last_stage_telemetry = dict(state["last_stage_telemetry"])
        except Exception as e:
            logger.warning("Could not load monitoring registry state: %s", e)

    def reload(self) -> None:
        """Reload runtime state from disk to pick up CLI/worker updates."""
        self._load_runtime_state()

    def save_state(self) -> None:
        """Persist runtime state (timestamps, errors, operational counters) to disk."""
        ensure_dir(self._state_path.parent)
        state_data = {
            sid: {
                "last_checked_at": src.last_checked_at,
                "last_success_at": src.last_success_at,
                "last_error_at": src.last_error_at,
                "last_error": src.last_error,
                "last_live_checked_at": src.last_live_checked_at,
                "last_live_success_at": src.last_live_success_at,
                "documents_discovered": src.documents_discovered,
                "documents_processed": src.documents_processed,
                "documents_rejected": src.documents_rejected,
                "documents_quarantined": src.documents_quarantined,
                "failed_count": src.failed_count,
                "retry_count": src.retry_count,
                "last_check_mode": src.last_check_mode,
                "tls_degraded": src.tls_degraded,
                "last_attempted_at": src.last_attempted_at,
                "last_connected_at": src.last_connected_at,
                "last_content_retrieved_at": src.last_content_retrieved_at,
                "last_extracted_at": src.last_extracted_at,
                "last_verified_sync_at": src.last_verified_sync_at,
                "tls_verified": src.tls_verified,
                "extraction_status": src.extraction_status,
                "empty_result_verified": src.empty_result_verified,
                "last_connector_error": src.last_connector_error,
                "last_stage_telemetry": src.last_stage_telemetry,
            }
            for sid, src in self._sources.items()
        }
        try:
            save_json(state_data, self._state_path)
        except Exception as e:
            logger.error("Failed to save monitoring registry state: %s", e)

    def get(self, source_id: str) -> Optional[MonitoringSource]:
        return self._sources.get(source_id)

    def get_all(self) -> list[MonitoringSource]:
        return sorted(self._sources.values(), key=lambda s: s.priority)

    def get_all_sources(self) -> list[MonitoringSource]:
        """Backward-compatible alias used by FreshnessService."""
        return self.get_all()

    def get_enabled(self) -> list[MonitoringSource]:
        return [s for s in self.get_all() if s.enabled]

    def get_central_sources(self, enabled_only: bool = True) -> list[MonitoringSource]:
        sources = [s for s in self.get_all() if s.jurisdiction == "central"]
        if enabled_only:
            sources = [s for s in sources if s.enabled]
        return sources

    def get_state_sources(
        self, state: Optional[str] = None, enabled_only: bool = True
    ) -> list[MonitoringSource]:
        sources = [s for s in self.get_all() if s.jurisdiction == "state"]
        if state:
            sources = [s for s in sources if (s.state or "").lower() == state.lower()]
        if enabled_only:
            sources = [s for s in sources if s.enabled]
        return sources

    def get_implemented_states(self) -> list[str]:
        return [
            s.state
            for s in self._sources.values()
            if s.jurisdiction == "state"
            and s.status == SourceStatus.IMPLEMENTED.value
            and s.state
        ]

    def mark_checked(
        self,
        source_id: str,
        success: bool,
        error: Optional[str] = None,
        *,
        live_check: bool = False,
        check_mode: Optional[str] = None,
        documents_discovered: Optional[int] = None,
        documents_processed: Optional[int] = None,
        documents_rejected: Optional[int] = None,
        documents_quarantined: Optional[int] = None,
        retries_used: int = 0,
        tls_degraded: Optional[bool] = None,
        endpoint_reachable: Optional[bool] = None,
        tls_verified: Optional[bool] = None,
        content_retrieved: Optional[bool] = None,
        content_extracted: Optional[bool] = None,
        records_validated: Optional[bool] = None,
        sync_completed: Optional[bool] = None,
        empty_result_verified: Optional[bool] = None,
        extraction_status: Optional[str] = None,
        connector_error: Optional[dict[str, Any]] = None,
    ) -> None:
        """
        Update check timestamps, errors, and operational telemetry for a source.

        CRITICAL INTEGRITY INVARIANTS (C-1 & C-4):
        1. ``last_live_success_at`` and ``last_verified_sync_at`` ONLY advance
           when ``live_check=True``, ``success=True``, strict TLS succeeded
           (``tls_verified=True`` and ``not tls_degraded``), content was
           retrieved and extracted, and synchronization completed (records
           discovered > 0 OR ``empty_result_verified=True``).
        2. Empty SPA probes and failed extractions NEVER advance
           ``last_live_success_at`` / ``last_verified_sync_at``.
        3. Historical stage timestamps are NEVER overwritten when a new attempt fails.
        4. Offline ``self_check`` runs NEVER erase persisted live TLS/error state.
        """
        src = self._sources.get(source_id)
        if not src:
            return
        now = datetime.now(timezone.utc).isoformat()
        resolved_mode = check_mode or ("live" if live_check else "self_check")

        src.last_checked_at = now
        src.last_attempted_at = now
        if retries_used > 0:
            src.retry_count += int(retries_used)

        # Offline self-check must NOT overwrite persisted live TLS/sync/error telemetry
        if not live_check and resolved_mode == "self_check":
            if src.last_check_mode is None:
                src.last_check_mode = "self_check"
            if success:
                src.last_success_at = now
            else:
                src.last_error_at = now
                src.last_error = error or "Unknown error"
                src.failed_count += 1
            self.save_state()
            return

        src.last_check_mode = resolved_mode
        if tls_degraded is not None:
            src.tls_degraded = bool(tls_degraded)

        if live_check:
            src.last_live_checked_at = now

            # Infer stage defaults for legacy callers while staying fail-closed on SPA/TLS
            eff_tls_ok = (
                bool(tls_verified)
                if tls_verified is not None
                else (success and not bool(tls_degraded))
            )
            eff_reachable = (
                bool(endpoint_reachable)
                if endpoint_reachable is not None
                else bool(success)
            )
            eff_retrieved = (
                bool(content_retrieved)
                if content_retrieved is not None
                else (bool(success) and eff_tls_ok)
            )

            # Empty SPA probe guard: never treat empty SPA response as extracted
            if content_extracted is not None:
                eff_extracted = bool(content_extracted)
            elif src.source_type == "spa_portal" and not documents_discovered and not empty_result_verified:
                eff_extracted = False
            else:
                eff_extracted = bool(success) and eff_retrieved

            eff_empty_verified = bool(empty_result_verified) if empty_result_verified is not None else False
            eff_validated = (
                bool(records_validated)
                if records_validated is not None
                else eff_extracted
            )

            has_valid_outcome = (
                (int(documents_discovered or 0) > 0) or eff_empty_verified
            )
            if sync_completed is not None:
                eff_sync_completed = (
                    bool(sync_completed)
                    and bool(success)
                    and eff_tls_ok
                    and not bool(src.tls_degraded)
                    and eff_retrieved
                    and eff_extracted
                    and has_valid_outcome
                )
            else:
                eff_sync_completed = (
                    bool(success)
                    and eff_tls_ok
                    and not bool(src.tls_degraded)
                    and eff_retrieved
                    and eff_extracted
                    and (
                        has_valid_outcome
                        if documents_discovered is not None
                        else (src.source_type != "spa_portal")
                    )
                )

            src.tls_verified = eff_tls_ok
            src.empty_result_verified = eff_empty_verified
            if extraction_status is not None:
                src.extraction_status = extraction_status
            elif not eff_extracted:
                src.extraction_status = (
                    "SPA_EXTRACTION_UNAVAILABLE"
                    if src.source_type == "spa_portal"
                    else "EXTRACTION_FAILED"
                )
            elif eff_empty_verified and not documents_discovered:
                src.extraction_status = "VERIFIED_EMPTY"
            else:
                src.extraction_status = "EXTRACTED"

            # Advance ONLY the stage timestamps actually achieved; preserve prior values on failure!
            if eff_reachable:
                src.last_connected_at = now
            if eff_tls_ok and eff_retrieved:
                src.last_content_retrieved_at = now
            if eff_tls_ok and eff_retrieved and eff_extracted:
                src.last_extracted_at = now

            src.last_stage_telemetry = {
                "connection_attempted": True,
                "endpoint_reachable": eff_reachable,
                "tls_verified": eff_tls_ok,
                "content_retrieved": eff_retrieved,
                "content_extracted": eff_extracted,
                "records_discovered": int(documents_discovered or 0),
                "records_validated": eff_validated,
                "sync_completed": eff_sync_completed,
                "empty_result_verified": eff_empty_verified,
                "extraction_status": src.extraction_status,
                "recorded_at": now,
            }

            if eff_sync_completed:
                src.last_success_at = now
                src.last_live_success_at = now
                src.last_verified_sync_at = now
                src.last_error = None
                src.last_error_at = None
                src.last_connector_error = None
            else:
                # Did NOT complete verified sync: DO NOT advance last_live_success_at!
                err_msg = error
                if not err_msg and isinstance(connector_error, dict):
                    err_msg = connector_error.get("message")
                if not err_msg and not eff_extracted:
                    err_msg = (
                        "SPA portal reachable, but legislative content extraction is unavailable (0 records)."
                        if src.source_type == "spa_portal"
                        else "Content extraction did not produce verified legislative records."
                    )
                src.last_error_at = now
                src.last_error = err_msg or "Synchronization did not complete verification requirements"
                if connector_error is not None:
                    src.last_connector_error = dict(connector_error)
                if not success:
                    src.failed_count += 1
        else:
            # Injected test mode (non-live)
            if success:
                src.last_success_at = now
                src.last_error = None
                src.last_error_at = None
                src.last_connector_error = None
            else:
                src.last_error_at = now
                src.last_error = error or "Unknown error"
                if connector_error is not None:
                    src.last_connector_error = dict(connector_error)
                src.failed_count += 1

        if documents_discovered is not None:
            src.documents_discovered = int(documents_discovered)
        if documents_processed is not None:
            src.documents_processed = int(documents_processed)
        if documents_rejected is not None:
            src.documents_rejected = int(documents_rejected)
        if documents_quarantined is not None:
            src.documents_quarantined = int(documents_quarantined)

        self.save_state()

    def count(self) -> int:
        return len(self._sources)

    def __repr__(self) -> str:
        enabled = len(self.get_enabled())
        return f"<MonitoringSourceRegistry total={len(self._sources)} enabled={enabled}>"
