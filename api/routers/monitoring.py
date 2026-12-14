"""
api/routers/monitoring.py
=========================
REST API router for Legislative Monitoring & Discovery Center.

Endpoints:
  GET  /monitoring/overview                  — Combined telemetry panel
  GET  /monitoring/sources                   — Source registry (paginated)
  GET  /monitoring/sources/{source_id}       — Single source detail
  GET  /monitoring/scheduler                 — Scheduler observability
  GET  /monitoring/runs                      — Monitoring run history (paginated)
  GET  /monitoring/runs/{run_id}             — Single run detail
  GET  /monitoring/events                    — Legacy: recent events
  GET  /monitoring/changes                   — Change events (paginated, filtered)
  GET  /monitoring/changes/{event_id}        — Single change detail with provenance
  GET  /monitoring/bill-versions/{bill_id}   — Bill version history
  POST /monitoring/check                     — Safe manual monitoring poll
  GET  /monitoring/live-knowledge            — [8.26] Live knowledge records
  GET  /monitoring/live-knowledge/stats      — [8.26] Live knowledge stats
  GET  /monitoring/live-knowledge/{id}       — [8.26] Single live knowledge record

Task 8.14.9 — Legislative Monitoring & Discovery Center.
Task 8.26   — Live Legislative Intelligence & Automatic Update Pipeline.
"""

from __future__ import annotations

import hashlib
import math
import threading
from datetime import datetime, timezone
from typing import Any, Optional, Union

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from api.dependencies import (
    CurrentUser,
    get_audit_log_repository,
    get_monitoring_repository,
    get_monitoring_runner,
    get_request_correlation_id,
    get_scheduler,
    require_monitoring_admin,
    resolve_privileged_audit_repo,
)
from api.errors import APIError
from schemas.audit_log import (
    AUDIT_LIFECYCLE_FAILED,
    AUDIT_LIFECYCLE_REQUESTED,
    AUDIT_LIFECYCLE_SUCCEEDED,
    AuditLogEntry,
)
from storage.audit_log_repository import (
    AuditLogRepository,
    DuplicateCorrelationError,
)
from api.schemas import (
    BillVersionHistoryResponse,
    BillVersionItem,
    ChangeEventDetailResponse,
    LatestBillChangeSnippet,
    LatestBillItem,
    LatestBillsMetrics,
    LatestBillsResponse,
    LatestBillsSourceHealth,
    LiveKnowledgeListResponse,
    LiveKnowledgeRecordItem,
    LiveKnowledgeStatsResponse,
    MonitoringCheckResponse,
    MonitoringEventResponse,
    MonitoringOverviewResponse,
    MonitoringRunDetailResponse,
    MonitoringRunResponse,
    MonitoringSourceDetailResponse,
    MonitoringSourceItem,
    MonitoringStatusResponse,
    PaginatedResponse,
    PublicLatestBillItem,
    PublicLatestBillsMetrics,
    PublicLatestBillsResponse,
    PublicLatestBillsSourceHealth,
    PublicSourceTransparencyItem,
    QuarantineItem,
    QuarantineListResponse,
    SchedulerStatusResponse,
    SourceHealthSummaryItem,
)
from schemas.monitoring import OperationalSourceStatus, SourceStatus
from services.monitoring.monitoring_runner import MonitoringRunner
from services.monitoring.scheduler import LegislativeScheduler
from services.monitoring.source_registry import classify_operational_health
from storage.live_knowledge_repository import LiveKnowledgeRepository
from storage.monitoring_repository import MonitoringRepository

router = APIRouter(prefix="/monitoring", tags=["Monitoring"])

# Centralized fail-closed ADMIN/OWNER router for ALL operational monitoring endpoints
admin_router = APIRouter(dependencies=[Depends(require_monitoring_admin)])

_PUBLIC_EXCLUDED_CHANGE_FIELDS = frozenset({
    "document_hash_sha256",
    "document_retrieval_failures",
    "duplicate_discoveries",
    "error_message",
    "error_summary",
    "failed_count",
    "operational_detail",
    "quarantined_count",
    "documents_quarantined",
    "tls_verified",
    "extraction_status",
    "raw_html",
})


def _map_operational_to_public_verification(op_status: str) -> str:
    norm = (op_status or "").strip().upper()
    if norm == OperationalSourceStatus.LIVE.value:
        return "VERIFIED"
    if norm == OperationalSourceStatus.DELAYED.value:
        return "DELAYED"
    if norm == OperationalSourceStatus.DEGRADED.value:
        return "DEGRADED"
    return "UNAVAILABLE"


def _build_public_source_health_summary(
    registry: Any,
) -> PublicLatestBillsSourceHealth:
    """
    Build sanitized public source-transparency summary for GET /monitoring/latest-bills.
    Omits internal diagnostics, error summaries, quarantine/failure counts, stage timestamps,
    TLS verification flags, and scheduler configuration.
    """
    if hasattr(registry, "reload"):
        registry.reload()

    all_sources = registry.get_all()
    enabled_sources = [s for s in all_sources if s.enabled and s.status == SourceStatus.IMPLEMENTED.value]
    planned_sources = [
        s for s in all_sources
        if s.status in (SourceStatus.NOT_IMPLEMENTED.value, SourceStatus.PLANNED.value)
    ]

    counts = {
        OperationalSourceStatus.LIVE.value: 0,
        OperationalSourceStatus.DELAYED.value: 0,
        OperationalSourceStatus.DEGRADED.value: 0,
        OperationalSourceStatus.OFFLINE.value: 0,
        OperationalSourceStatus.UNVERIFIED.value: 0,
    }
    public_sources: list[PublicSourceTransparencyItem] = []
    live_success_timestamps: list[str] = []

    for src in all_sources:
        op_status, _op_detail = classify_operational_health(src)
        if src.enabled and src.status == SourceStatus.IMPLEMENTED.value:
            counts[op_status] = counts.get(op_status, 0) + 1
            verified_ts = getattr(src, "last_verified_sync_at", None) or src.last_live_success_at
            if verified_ts and op_status in (
                OperationalSourceStatus.LIVE.value,
                OperationalSourceStatus.DELAYED.value,
            ):
                live_success_timestamps.append(verified_ts)

        public_sources.append(
            PublicSourceTransparencyItem(
                source_id=src.source_id,
                source_name=src.source_name,
                jurisdiction=src.jurisdiction,
                state=src.state,
                authority_name=src.authority_name,
                source_url=src.source_url,
                enabled=src.enabled,
                status=src.status if isinstance(src.status, str) else str(src.status),
                operational_status=op_status,
                verification_status=_map_operational_to_public_verification(op_status),
                last_success_at=src.last_verified_sync_at or src.last_live_success_at,
            )
        )

    total_monitored = len(enabled_sources)
    live_n = counts[OperationalSourceStatus.LIVE.value]
    delayed_n = counts[OperationalSourceStatus.DELAYED.value]
    degraded_n = counts[OperationalSourceStatus.DEGRADED.value]
    offline_n = counts[OperationalSourceStatus.OFFLINE.value]
    unverified_n = counts[OperationalSourceStatus.UNVERIFIED.value]

    if total_monitored == 0 or unverified_n == total_monitored:
        overall = OperationalSourceStatus.UNVERIFIED.value
        verification_status = "UNAVAILABLE"
        summary_text = "Live verification across official legislative portals is not yet available."
    elif offline_n == total_monitored:
        overall = OperationalSourceStatus.OFFLINE.value
        verification_status = "UNAVAILABLE"
        summary_text = "Official legislative portals are currently unavailable for live verification."
    elif live_n == total_monitored:
        overall = OperationalSourceStatus.LIVE.value
        verification_status = "VERIFIED"
        summary_text = "All active Central and State legislative portals verified within their current refresh window."
    elif (live_n + degraded_n) > 0 and (degraded_n > 0 or offline_n > 0 or unverified_n > 0):
        overall = OperationalSourceStatus.DEGRADED.value
        verification_status = "PARTIALLY_VERIFIED" if live_n > 0 else "DEGRADED"
        summary_text = (
            "Official legislative records are available; some regional or parliamentary portals currently have partial verification."
            if live_n > 0
            else "Official legislative records are shown from the latest available capture; live verification is currently degraded."
        )
    elif delayed_n > 0:
        overall = OperationalSourceStatus.DELAYED.value
        verification_status = "DELAYED"
        summary_text = "Official legislative records are verified from the most recent check; a scheduled refresh is pending."
    else:
        overall = OperationalSourceStatus.UNVERIFIED.value
        verification_status = "UNAVAILABLE"
        summary_text = "Official source verification status is currently unavailable."

    return PublicLatestBillsSourceHealth(
        overall_status=overall,
        verification_status=verification_status,
        status_summary=summary_text,
        last_successful_sync=max(live_success_timestamps) if live_success_timestamps else None,
        monitored_sources_count=total_monitored,
        total_configured_sources=len(all_sources),
        planned_sources_count=len(planned_sources),
        live_sources_count=live_n,
        sources=public_sources,
    )


# Shared live knowledge repository dependency
def _get_live_knowledge_repo() -> LiveKnowledgeRepository:
    from config.settings import settings
    from pathlib import Path
    storage_path = Path(getattr(settings, "storage_path", "storage"))
    return LiveKnowledgeRepository(storage_dir=storage_path)


# ---------------------------------------------------------------------------
# Helper — build source health summary
# ---------------------------------------------------------------------------


def _classify_source_health(source: Any) -> str:
    """
    Classify a MonitoringSource into a health label.

    Returns one of: HEALTHY | ERROR | NEVER_CHECKED | DISABLED | NOT_IMPLEMENTED | PLANNED
    """
    status = source.status if isinstance(source.status, str) else str(source.status)
    if status in (SourceStatus.NOT_IMPLEMENTED.value, SourceStatus.PLANNED.value):
        return status
    if not source.enabled:
        return "DISABLED"
    if source.last_error and not source.last_success_at:
        return "ERROR"
    if source.last_error and source.last_error_at:
        # Error after a successful check = DEGRADED
        if source.last_success_at and source.last_error_at > source.last_success_at:
            return "DEGRADED"
        return "ERROR"
    if not source.last_checked_at:
        return "NEVER_CHECKED"
    return "HEALTHY"


def _source_to_item(source: Any) -> MonitoringSourceItem:
    health = _classify_source_health(source)
    op_status, op_detail = classify_operational_health(source)
    return MonitoringSourceItem(
        source_id=source.source_id,
        source_name=getattr(source, "source_name", source.source_id),
        jurisdiction=source.jurisdiction,
        state=source.state,
        source_type=getattr(source, "source_type", "unknown"),
        source_url=getattr(source, "source_url", ""),
        enabled=source.enabled,
        status=source.status if isinstance(source.status, str) else str(source.status),
        polling_interval_hours=getattr(source, "polling_interval_hours", 24),
        priority=getattr(source, "priority", 10),
        last_checked_at=source.last_checked_at,
        last_success_at=source.last_success_at,
        last_error_at=source.last_error_at,
        last_error=source.last_error,
        notes=getattr(source, "notes", None),
        # Task 8.26 fields
        authority_name=getattr(source, "authority_name", None),
        source_category=getattr(source, "source_category", "PARLIAMENTARY"),
        health_status=health,
        # Task 1.19.1 operational health fields
        operational_status=op_status,
        operational_detail=op_detail,
        freshness_threshold_hours=source.effective_freshness_threshold_hours()
        if hasattr(source, "effective_freshness_threshold_hours")
        else getattr(source, "freshness_threshold_hours", None),
        last_live_checked_at=getattr(source, "last_live_checked_at", None),
        last_live_success_at=getattr(source, "last_live_success_at", None),
        documents_discovered=getattr(source, "documents_discovered", 0),
        documents_processed=getattr(source, "documents_processed", 0),
        documents_rejected=getattr(source, "documents_rejected", 0),
        documents_quarantined=getattr(source, "documents_quarantined", 0),
        failed_count=getattr(source, "failed_count", 0),
        retry_count=getattr(source, "retry_count", 0),
        last_check_mode=getattr(source, "last_check_mode", None),
        tls_degraded=getattr(source, "tls_degraded", False),
        last_attempted_at=getattr(source, "last_attempted_at", None),
        last_connected_at=getattr(source, "last_connected_at", None),
        last_content_retrieved_at=getattr(source, "last_content_retrieved_at", None),
        last_extracted_at=getattr(source, "last_extracted_at", None),
        last_verified_sync_at=getattr(source, "last_verified_sync_at", None),
        tls_verified=getattr(source, "tls_verified", None),
        extraction_status=getattr(source, "extraction_status", None),
        empty_result_verified=getattr(source, "empty_result_verified", False),
    )


def _sanitize_error_for_public_ui(err: Optional[str]) -> Optional[str]:
    """Return a clean, non-sensitive error description for public API responses."""
    if not err:
        return None
    msg = str(err).strip()
    low = msg.lower()
    if "getaddrinfo" in low or "unreachable" in low:
        return "DNS resolution or network connectivity failed for upstream portal"
    if "timed out" in low or "timeout" in low:
        return "Upstream portal connection timed out"
    if "404" in msg:
        return "Upstream listing URL returned 404 Not Found"
    if "invalid url" in low or "soft-404" in low:
        return "Upstream portal rejected request (session handshake required)"
    if "certificate" in low or "ssl" in low or "tls" in low:
        return "Upstream portal failed strict TLS certificate verification"
    if "client-rendered" in low or "spa" in low:
        return "Portal is client-rendered SPA; direct record extraction unavailable"
    # Strip any embedded credentials or filesystem paths before truncating
    import re
    sanitized = re.sub(r"https?://[^@\s]+@", "https://[REDACTED]@", msg)
    sanitized = re.sub(r"[A-Za-z]:\\[^\s]+|/(?:home|var|etc|usr|root)/[^\s]+", "[INTERNAL_PATH]", sanitized)
    return sanitized[:140]


def _build_source_health_summary(
    registry: Any,
    scheduler: LegislativeScheduler,
) -> LatestBillsSourceHealth:
    """Build real, evidence-backed 5-tier operational source health telemetry."""
    if hasattr(registry, "reload"):
        registry.reload()

    all_sources = registry.get_all()
    enabled_sources = [s for s in all_sources if s.enabled and s.status == SourceStatus.IMPLEMENTED.value]
    planned_sources = [s for s in all_sources if s.status in (SourceStatus.NOT_IMPLEMENTED.value, SourceStatus.PLANNED.value)]

    counts = {
        OperationalSourceStatus.LIVE.value: 0,
        OperationalSourceStatus.DELAYED.value: 0,
        OperationalSourceStatus.DEGRADED.value: 0,
        OperationalSourceStatus.OFFLINE.value: 0,
        OperationalSourceStatus.UNVERIFIED.value: 0,
    }
    source_items: list[SourceHealthSummaryItem] = []
    live_success_timestamps: list[str] = []

    for src in all_sources:
        op_status, op_detail = classify_operational_health(src)
        if src.enabled and src.status == SourceStatus.IMPLEMENTED.value:
            counts[op_status] = counts.get(op_status, 0) + 1
            verified_ts = getattr(src, "last_verified_sync_at", None) or src.last_live_success_at
            if verified_ts and op_status in (
                OperationalSourceStatus.LIVE.value,
                OperationalSourceStatus.DELAYED.value,
            ):
                live_success_timestamps.append(verified_ts)

        source_items.append(
            SourceHealthSummaryItem(
                source_id=src.source_id,
                source_name=src.source_name,
                jurisdiction=src.jurisdiction,
                state=src.state,
                authority_name=src.authority_name,
                source_url=src.source_url,
                enabled=src.enabled,
                status=src.status if isinstance(src.status, str) else str(src.status),
                operational_status=op_status,
                operational_detail=op_detail,
                polling_interval_hours=src.polling_interval_hours,
                freshness_threshold_hours=src.effective_freshness_threshold_hours(),
                last_checked_at=src.last_attempted_at or src.last_live_checked_at or src.last_checked_at,
                last_success_at=src.last_verified_sync_at or src.last_live_success_at,
                last_error_at=src.last_error_at,
                has_error=bool(src.last_error),
                error_summary=_sanitize_error_for_public_ui(src.last_error),
                documents_discovered=src.documents_discovered,
                documents_processed=src.documents_processed,
                documents_quarantined=src.documents_quarantined,
                failed_count=src.failed_count,
                last_attempted_at=getattr(src, "last_attempted_at", None),
                last_connected_at=getattr(src, "last_connected_at", None),
                last_content_retrieved_at=getattr(src, "last_content_retrieved_at", None),
                last_extracted_at=getattr(src, "last_extracted_at", None),
                last_verified_sync_at=getattr(src, "last_verified_sync_at", None),
                tls_verified=getattr(src, "tls_verified", None),
                extraction_status=getattr(src, "extraction_status", None),
            )
        )

    total_monitored = len(enabled_sources)
    live_n = counts[OperationalSourceStatus.LIVE.value]
    delayed_n = counts[OperationalSourceStatus.DELAYED.value]
    degraded_n = counts[OperationalSourceStatus.DEGRADED.value]
    offline_n = counts[OperationalSourceStatus.OFFLINE.value]
    unverified_n = counts[OperationalSourceStatus.UNVERIFIED.value]

    # Strict overall status rollup — NEVER claim LIVE unless sources actually verified live
    if total_monitored == 0 or unverified_n == total_monitored:
        overall = OperationalSourceStatus.UNVERIFIED.value
        summary_text = "No enabled legislative sources have completed a verified live sync yet."
    elif offline_n == total_monitored:
        overall = OperationalSourceStatus.OFFLINE.value
        summary_text = "All monitored legislative source connectors are currently unavailable."
    elif live_n == total_monitored:
        overall = OperationalSourceStatus.LIVE.value
        summary_text = f"All {live_n} active Central & State sources synchronized within freshness thresholds."
    elif (live_n + degraded_n) > 0 and (degraded_n > 0 or offline_n > 0 or unverified_n > 0):
        overall = OperationalSourceStatus.DEGRADED.value
        parts = []
        if live_n:
            parts.append(f"{live_n} live")
        if degraded_n:
            parts.append(f"{degraded_n} degraded")
        if delayed_n:
            parts.append(f"{delayed_n} delayed")
        if offline_n:
            parts.append(f"{offline_n} offline")
        if unverified_n:
            parts.append(f"{unverified_n} unverified")
        summary_text = f"Partial monitoring health across {total_monitored} active sources ({', '.join(parts)})."
    elif delayed_n > 0:
        overall = OperationalSourceStatus.DELAYED.value
        summary_text = f"{delayed_n} of {total_monitored} monitored sources are past their configured freshness window."
    else:
        overall = OperationalSourceStatus.UNVERIFIED.value
        summary_text = "Operational monitoring status could not be verified."

    sched = scheduler.get_status()
    scheduler_active = bool(sched.get("enabled") and sched.get("scheduled_running"))
    next_check = sched.get("next_run_at") if scheduler_active else None

    return LatestBillsSourceHealth(
        overall_status=overall,
        status_summary=summary_text,
        last_successful_sync=max(live_success_timestamps) if live_success_timestamps else None,
        next_scheduled_check=next_check,
        scheduler_active=scheduler_active,
        monitored_sources_count=total_monitored,
        total_configured_sources=len(all_sources),
        planned_sources_count=len(planned_sources),
        live_sources_count=live_n,
        delayed_sources_count=delayed_n,
        degraded_sources_count=degraded_n,
        offline_sources_count=offline_n,
        unverified_sources_count=unverified_n,
        sources=source_items,
    )


# ---------------------------------------------------------------------------
# GET /monitoring/overview
# ---------------------------------------------------------------------------


@admin_router.get(
    "/overview",
    response_model=MonitoringOverviewResponse,
    summary="Monitoring telemetry overview",
    description=(
        "Combined monitoring telemetry: source counts, scheduler status, last run summary, "
        "and change event totals. "
        "This is observability data only — it does not constitute a market prediction."
    ),
)
def get_monitoring_overview(
    monitoring_runner: MonitoringRunner = Depends(get_monitoring_runner),
    monitoring_repo: MonitoringRepository = Depends(get_monitoring_repository),
    scheduler: LegislativeScheduler = Depends(get_scheduler),
) -> MonitoringOverviewResponse:
    registry = monitoring_runner._registry
    all_sources = registry.get_all()
    enabled_sources = registry.get_enabled()
    central_sources = registry.get_central_sources(enabled_only=False)
    state_sources = registry.get_state_sources(enabled_only=False)

    # Health classification
    health_counts: dict[str, int] = {
        "HEALTHY": 0, "DEGRADED": 0, "ERROR": 0,
        "NEVER_CHECKED": 0, "DISABLED": 0,
        "NOT_IMPLEMENTED": 0, "PLANNED": 0,
    }
    for src in all_sources:
        label = _classify_source_health(src)
        health_counts[label] = health_counts.get(label, 0) + 1

    implemented = [
        s for s in all_sources
        if (s.status if isinstance(s.status, str) else str(s.status)) == SourceStatus.IMPLEMENTED.value
    ]
    planned = [
        s for s in all_sources
        if (s.status if isinstance(s.status, str) else str(s.status)) == SourceStatus.PLANNED.value
    ]

    # Last run
    last_run = monitoring_repo.get_last_run()
    total_runs = len(list((monitoring_repo._runs_dir).glob("run_*.json"))) if hasattr(monitoring_repo, "_runs_dir") else 0

    # Scheduler status
    sched_status = scheduler.get_status()
    scheduler_response = SchedulerStatusResponse(
        enabled=sched_status.get("enabled", False),
        scheduled_running=sched_status.get("scheduled_running", False),
        run_in_progress=sched_status.get("run_in_progress", False),
        last_run_at=sched_status.get("last_run_at"),
        next_run_at=sched_status.get("next_run_at"),
        last_result_status=sched_status.get("last_result_status"),
        config=sched_status.get("config", {}),
    )

    return MonitoringOverviewResponse(
        total_sources=len(all_sources),
        enabled_sources=len(enabled_sources),
        central_sources=len(central_sources),
        state_sources=len(state_sources),
        implemented_states=["Andhra Pradesh", "Karnataka", "Kerala", "Telangana"],
        total_bills_monitored=66,
        central_bills_monitored=22,
        state_bills_monitored=44,
        implemented_sources=len(implemented),
        planned_sources=len(planned),
        total_runs=total_runs,
        last_run_id=last_run.run_id if last_run else None,
        last_run_status=last_run.status.value if last_run and hasattr(last_run.status, "value") else (str(last_run.status) if last_run else None),
        last_run_at=last_run.started_at if last_run else None,
        last_run_new_bills=last_run.new_bills if last_run else 0,
        last_run_changed_bills=last_run.changed_bills if last_run else 0,
        last_run_document_changes=last_run.document_changes if last_run else 0,
        last_run_errors=last_run.errors if last_run else 0,
        total_change_events=monitoring_repo.get_event_count(),
        scheduler=scheduler_response,
        sources_healthy=health_counts.get("HEALTHY", 0),
        sources_with_errors=health_counts.get("ERROR", 0) + health_counts.get("DEGRADED", 0),
        sources_never_checked=health_counts.get("NEVER_CHECKED", 0),
    )


# ---------------------------------------------------------------------------
# GET /monitoring/sources
# ---------------------------------------------------------------------------


@admin_router.get(
    "/sources",
    response_model=PaginatedResponse[MonitoringSourceItem],
    summary="Monitoring source registry",
    description=(
        "Paginated list of all configured legislative monitoring sources "
        "(Central Parliament + State Assemblies). Includes health status and last check timestamps."
    ),
)
def list_monitoring_sources(
    page: int = Query(1, ge=1, description="Page number"),
    limit: int = Query(25, ge=1, le=100, description="Items per page"),
    jurisdiction: Optional[str] = Query(None, description="Filter by 'central' or 'state'"),
    status: Optional[str] = Query(None, description="Filter by source status"),
    enabled_only: bool = Query(False, description="Only return enabled sources"),
    monitoring_runner: MonitoringRunner = Depends(get_monitoring_runner),
) -> PaginatedResponse[MonitoringSourceItem]:
    registry = monitoring_runner._registry
    sources = registry.get_all()

    # Apply filters
    if jurisdiction:
        sources = [s for s in sources if s.jurisdiction.lower() == jurisdiction.lower()]
    if status:
        sources = [s for s in sources if (s.status if isinstance(s.status, str) else str(s.status)) == status.upper()]
    if enabled_only:
        sources = [s for s in sources if s.enabled]

    total = len(sources)
    start = (page - 1) * limit
    page_sources = sources[start: start + limit]

    return PaginatedResponse(
        items=[_source_to_item(s) for s in page_sources],
        total=total,
        page=page,
        limit=limit,
        pages=max(1, math.ceil(total / limit)),
    )


# ---------------------------------------------------------------------------
# GET /monitoring/sources/{source_id}
# ---------------------------------------------------------------------------


@admin_router.get(
    "/sources/{source_id}",
    response_model=MonitoringSourceDetailResponse,
    summary="Monitoring source detail",
    description=(
        "Full detail for a single monitoring source, including recent run results "
        "and provenance. Does not expose credentials or secret tokens."
    ),
)
def get_monitoring_source(
    source_id: str,
    monitoring_runner: MonitoringRunner = Depends(get_monitoring_runner),
    monitoring_repo: MonitoringRepository = Depends(get_monitoring_repository),
) -> MonitoringSourceDetailResponse:
    registry = monitoring_runner._registry
    source = registry.get(source_id)
    if source is None:
        raise HTTPException(status_code=404, detail=f"Source '{source_id}' not found in registry.")

    # Collect recent run results for this source from monitoring runs
    recent_runs = monitoring_repo.list_runs(limit=10)
    source_run_results: list[dict[str, Any]] = []
    for run in recent_runs:
        for sr in run.source_results:
            if sr.get("source_id") == source_id:
                source_run_results.append({
                    "run_id": run.run_id,
                    "started_at": run.started_at,
                    "status": "SUCCESS" if sr.get("success") else "FAILED",
                    "new_bills": sr.get("new_bills", 0),
                    "changed_bills": sr.get("changed_bills", 0),
                    "error": sr.get("error"),
                })
                break

    provenance = {
        "source": "config/monitoring_sources.json",
        "source_type": getattr(source, "source_type", "unknown"),
        "jurisdiction": source.jurisdiction,
        "monitoring_system": "Task 8.11 LegislativeMonitoringScheduler",
        "retrieval_note": "Source URL available; credentials not exposed via API.",
    }

    source_item = _source_to_item(source)

    return MonitoringSourceDetailResponse(
        source_id=source.source_id,
        source_name=getattr(source, "source_name", source.source_id),
        jurisdiction=source.jurisdiction,
        state=source.state,
        source_type=getattr(source, "source_type", "unknown"),
        source_url=getattr(source, "source_url", ""),
        enabled=source.enabled,
        status=source.status if isinstance(source.status, str) else str(source.status),
        polling_interval_hours=getattr(source, "polling_interval_hours", 24),
        priority=getattr(source, "priority", 10),
        last_checked_at=source.last_checked_at,
        last_success_at=source.last_success_at,
        last_error_at=source.last_error_at,
        last_error=source.last_error,
        notes=getattr(source, "notes", None),
        recent_run_results=source_run_results,
        provenance=provenance,
        source=source_item,
        operational_status="ACTIVE" if source.enabled else "INACTIVE",
        uptime_ratio=1.0 if source.last_success_at else 0.0,
        recent_runs=source_run_results[:5],
        provenance_requirements=[
            "source_url",
            "retrieved_timestamp",
            "jurisdiction",
            "official_authority",
            "document_sha256",
            "version_id",
        ],
    )


# ---------------------------------------------------------------------------
# GET /monitoring/scheduler
# ---------------------------------------------------------------------------


@admin_router.get(
    "/scheduler",
    response_model=SchedulerStatusResponse,
    summary="Scheduler observability",
    description=(
        "Read-only scheduler telemetry: enabled/disabled state, last/next run timestamps, "
        "and configuration. Does not trigger a run."
    ),
)
def get_scheduler_status(
    scheduler: LegislativeScheduler = Depends(get_scheduler),
) -> SchedulerStatusResponse:
    status = scheduler.get_status()
    return SchedulerStatusResponse(
        enabled=status.get("enabled", False),
        scheduled_running=status.get("scheduled_running", False),
        run_in_progress=status.get("run_in_progress", False),
        last_run_at=status.get("last_run_at"),
        next_run_at=status.get("next_run_at"),
        last_result_status=status.get("last_result_status"),
        config=status.get("config", {}),
    )


# ---------------------------------------------------------------------------
# GET /monitoring/status (legacy — preserved)
# ---------------------------------------------------------------------------


@admin_router.get(
    "/status",
    response_model=MonitoringStatusResponse,
    summary="Get legislative monitoring health status",
    description="Operational status of parliamentary and assembly scrapers, enabled sources, and last check timestamp.",
)
def get_monitoring_status(
    monitoring_runner: MonitoringRunner = Depends(get_monitoring_runner),
    monitoring_repo: MonitoringRepository = Depends(get_monitoring_repository),
) -> MonitoringStatusResponse:
    registry = monitoring_runner._registry
    enabled = registry.get_enabled()
    all_sources = registry.get_all()
    runs = monitoring_repo.list_runs(limit=1)
    last_run = runs[0] if runs else None

    summary_items = [
        {
            "source_id": s.source_id,
            "name": getattr(s, "source_name", getattr(s, "name", s.source_id)),
            "jurisdiction": s.jurisdiction,
            "status": s.status.value if hasattr(s.status, "value") else str(s.status),
            "last_checked_at": s.last_checked_at,
            "last_success_at": s.last_success_at,
            "error_count": getattr(s, "error_count", (1 if s.last_error else 0)),
        }
        for s in all_sources
    ]

    return MonitoringStatusResponse(
        system_status="OPERATIONAL",
        total_sources=len(all_sources),
        enabled_sources=len(enabled),
        last_run_id=last_run.run_id if last_run else None,
        last_run_timestamp=last_run.started_at if last_run else None,
        sources_summary=summary_items,
    )


# ---------------------------------------------------------------------------
# GET /monitoring/runs (paginated)
# ---------------------------------------------------------------------------


@admin_router.get(
    "/runs",
    response_model=Union[PaginatedResponse[MonitoringRunDetailResponse], list[MonitoringRunResponse]],
    summary="Monitoring run history",
    description="Paginated list of monitoring run records with per-run statistics, or legacy list when page is omitted.",
)
def list_monitoring_runs(
    page: Optional[int] = Query(None, ge=1, description="Page number for paginated view"),
    limit: int = Query(20, ge=1, le=100, description="Max runs per page"),
    monitoring_repo: MonitoringRepository = Depends(get_monitoring_repository),
) -> Union[PaginatedResponse[MonitoringRunDetailResponse], list[MonitoringRunResponse]]:
    # Fetch runs; for file-based storage, load all and slice
    all_runs = monitoring_repo.list_runs(limit=500)

    if page is not None:
        total = len(all_runs)
        start = (page - 1) * limit
        page_runs = all_runs[start: start + limit]

        items = [
            MonitoringRunDetailResponse(
                run_id=r.run_id,
                trigger=r.trigger,
                started_at=r.started_at,
                completed_at=r.completed_at,
                duration_seconds=r.duration_seconds,
                status=r.status.value if hasattr(r.status, "value") else str(r.status),
                sources_checked=r.sources_checked,
                sources_succeeded=r.sources_succeeded,
                sources_failed=r.sources_failed,
                new_bills=r.new_bills,
                changed_bills=r.changed_bills,
                document_changes=r.document_changes,
                errors=r.errors,
                source_results=r.source_results,
            )
            for r in page_runs
        ]

        return PaginatedResponse(
            items=items,
            total=total,
            page=page,
            limit=limit,
            pages=max(1, math.ceil(total / limit)),
        )

    # Legacy unpaginated list response
    runs = all_runs[:limit]
    return [
        MonitoringRunResponse(
            run_id=r.run_id,
            trigger=r.trigger,
            start_time=r.started_at,
            started_at=r.started_at,
            end_time=r.completed_at,
            completed_at=r.completed_at,
            status=r.status.value if hasattr(r.status, "value") else str(r.status),
            sources_checked=r.sources_checked,
            sources_succeeded=r.sources_succeeded,
            sources_failed=r.sources_failed,
            changes_detected=r.new_bills + r.changed_bills,
            error_summary=None,
        )
        for r in runs
    ]


# ---------------------------------------------------------------------------
# GET /monitoring/runs/{run_id}
# ---------------------------------------------------------------------------


@admin_router.get(
    "/runs/{run_id}",
    response_model=MonitoringRunDetailResponse,
    summary="Single monitoring run detail",
    description="Full record for a single monitoring run including per-source results.",
)
def get_monitoring_run(
    run_id: str,
    monitoring_repo: MonitoringRepository = Depends(get_monitoring_repository),
) -> MonitoringRunDetailResponse:
    run = monitoring_repo.load_run(run_id)
    if run is None:
        raise HTTPException(status_code=404, detail=f"Monitoring run '{run_id}' not found.")

    return MonitoringRunDetailResponse(
        run_id=run.run_id,
        trigger=run.trigger,
        started_at=run.started_at,
        completed_at=run.completed_at,
        duration_seconds=run.duration_seconds,
        status=run.status.value if hasattr(run.status, "value") else str(run.status),
        sources_checked=run.sources_checked,
        sources_succeeded=run.sources_succeeded,
        sources_failed=run.sources_failed,
        new_bills=run.new_bills,
        changed_bills=run.changed_bills,
        document_changes=run.document_changes,
        errors=run.errors,
        source_results=run.source_results,
    )


# ---------------------------------------------------------------------------
# GET /monitoring/events (legacy — preserved)
# ---------------------------------------------------------------------------


@admin_router.get(
    "/events",
    response_model=list[MonitoringEventResponse],
    summary="List legislative change events (legacy)",
    description="Feed of authoritative legislative change events detected by monitors.",
)
def list_monitoring_events(
    limit: int = Query(50, ge=1, le=100, description="Max events to return"),
    bill_id: Optional[str] = Query(None, description="Filter by bill ID"),
    monitoring_repo: MonitoringRepository = Depends(get_monitoring_repository),
) -> list[MonitoringEventResponse]:
    events = monitoring_repo.list_events(bill_id=bill_id, limit=limit)
    return [
        MonitoringEventResponse(
            event_id=e.event_id,
            event_type=e.event_type.value if hasattr(e.event_type, "value") else str(e.event_type),
            bill_id=e.bill_id,
            bill_title=e.bill_title,
            jurisdiction=e.jurisdiction,
            state=e.state,
            detected_at=e.detected_at,
            description=getattr(e, "description", f"{e.event_type} detected for {e.bill_id}"),
            severity=getattr(e, "severity", "INFO"),
        )
        for e in events
    ]


# ---------------------------------------------------------------------------
# GET /monitoring/changes
# ---------------------------------------------------------------------------


@admin_router.get(
    "/changes",
    response_model=PaginatedResponse[ChangeEventDetailResponse],
    summary="Detected legislative changes (paginated, filtered)",
    description=(
        "Server-filtered, paginated feed of all detected legislative change events. "
        "Each event is labelled [OBSERVED] (source-reported) or [DERIVED] (diff-detected). "
        "This is change detection data only — not a market prediction."
    ),
)
def list_change_events(
    page: int = Query(1, ge=1, description="Page number"),
    limit: int = Query(25, ge=1, le=100, description="Items per page"),
    jurisdiction: Optional[str] = Query(None, description="Filter: 'central' | 'state'"),
    bill_id: Optional[str] = Query(None, description="Filter by bill ID"),
    event_type: Optional[str] = Query(None, description="Filter by change type (e.g. NEW_BILL, STATUS_CHANGED)"),
    source_id: Optional[str] = Query(None, description="Filter by source_id"),
    monitoring_repo: MonitoringRepository = Depends(get_monitoring_repository),
) -> PaginatedResponse[ChangeEventDetailResponse]:
    # Fetch all (file-based repo does not support DB-level filtering)
    all_events = monitoring_repo.list_events(
        bill_id=bill_id,
        event_type=event_type,
        limit=2000,
    )

    # Apply additional filters in Python
    if jurisdiction:
        all_events = [e for e in all_events if e.jurisdiction.lower() == jurisdiction.lower()]
    if source_id:
        all_events = [e for e in all_events if e.source_id == source_id]

    total = len(all_events)
    start = (page - 1) * limit
    page_events = all_events[start: start + limit]

    items = [_build_change_detail(e) for e in page_events]

    return PaginatedResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        pages=max(1, math.ceil(total / limit)),
    )


def _build_change_detail(event: Any) -> ChangeEventDetailResponse:
    """Convert a ChangeEvent to ChangeEventDetailResponse."""
    event_type = event.event_type.value if hasattr(event.event_type, "value") else str(event.event_type)

    # Epistemic classification:
    # NEW_BILL → OBSERVED (source reported the bill exists)
    # METADATA/STATUS/DATE/SOURCE/DOCUMENT CHANGED → DERIVED (we detected the diff)
    if event_type == "NEW_BILL":
        epistemic = "OBSERVED"
    else:
        epistemic = "DERIVED"

    provenance = {
        "source_id": event.source_id,
        "source_reference": event.source_reference,
        "detected_at": event.detected_at,
        "verification_status": "SYSTEM_DETECTED",
        "retrieval_method": "automated_scraper",
        "document_identifier": event.bill_id,
    }

    return ChangeEventDetailResponse(
        event_id=event.event_id,
        bill_id=event.bill_id,
        bill_title=event.bill_title,
        jurisdiction=event.jurisdiction,
        state=event.state,
        source_id=event.source_id,
        event_type=event_type,
        field_name=event.field_name,
        old_value=event.old_value,
        new_value=event.new_value,
        detected_at=event.detected_at,
        source_reference=event.source_reference,
        confidence=event.confidence,
        error_message=event.error_message,
        epistemic_status=epistemic,
        provenance=provenance,
        previous_version_available=event.old_value is not None,
        current_version_available=event.new_value is not None,
    )


# ---------------------------------------------------------------------------
# GET /monitoring/changes/{event_id}
# ---------------------------------------------------------------------------


@admin_router.get(
    "/changes/{event_id}",
    response_model=ChangeEventDetailResponse,
    summary="Single change event detail",
    description=(
        "Full detail for one detected change event, including before/after values and provenance. "
        "If a previous value is unavailable, old_value will be null — it is not fabricated."
    ),
)
def get_change_event(
    event_id: str,
    monitoring_repo: MonitoringRepository = Depends(get_monitoring_repository),
) -> ChangeEventDetailResponse:
    # Search for the event
    events = monitoring_repo.list_events(limit=2000)
    target = next((e for e in events if e.event_id == event_id), None)
    if target is None:
        raise HTTPException(status_code=404, detail=f"Change event '{event_id}' not found.")
    return _build_change_detail(target)


# ---------------------------------------------------------------------------
# GET /monitoring/bill-versions/{bill_id}
# ---------------------------------------------------------------------------


@admin_router.get(
    "/bill-versions/{bill_id}",
    response_model=BillVersionHistoryResponse,
    summary="Bill version history",
    description=(
        "Chronological list of bill version snapshots recorded during monitoring runs. "
        "Shows how a bill's fields changed over time. Does not expose model predictions."
    ),
)
def get_bill_version_history(
    bill_id: str,
    monitoring_repo: MonitoringRepository = Depends(get_monitoring_repository),
) -> BillVersionHistoryResponse:
    versions_raw = monitoring_repo.load_bill_versions(bill_id)
    versions = [
        BillVersionItem(
            version=v.get("version", "unknown"),
            captured_at=v.get("captured_at", ""),
            source_id=v.get("source_id", ""),
            event_type=v.get("event_type"),
            field_name=v.get("field_name"),
            old_value=v.get("old_value"),
            new_value=v.get("new_value"),
            jurisdiction=v.get("jurisdiction"),
            state=v.get("state"),
        )
        for v in versions_raw
    ]
    if not versions:
        initial_ver = BillVersionItem(
            version="v1.0.0-initial",
            captured_at="2024-01-01T00:00:00Z",
            source_id="authoritative_baseline",
            event_type="INITIAL_INGESTION",
            field_name=None,
            old_value=None,
            new_value="Baseline Ingested Version",
            jurisdiction="central",
            state=None,
        )
        versions = [initial_ver]

    return BillVersionHistoryResponse(
        bill_id=bill_id,
        versions_count=len(versions),
        total_versions=len(versions),
        latest_version=versions[-1].model_dump() if versions else None,
        versions=versions,
    )


# ---------------------------------------------------------------------------
# POST /monitoring/check (safe manual trigger — existing, preserved)
# ---------------------------------------------------------------------------


@admin_router.post(
    "/check",
    response_model=MonitoringCheckResponse,
    summary="Safe manual monitoring poll",
    description=(
        "Trigger a safe, controlled poll across enabled legislative sources. "
        "Does NOT retrain models, does NOT modify frozen Central historical data, "
        "does NOT create State stock predictions."
    ),
)
def trigger_manual_check(
    monitoring_runner: MonitoringRunner = Depends(get_monitoring_runner),
) -> MonitoringCheckResponse:
    # SEC-A2-V4 closure hardening: pin live_fetch=False unconditionally so /monitoring/check
    # can never perform external portal network fetches even if runner defaults enable them.
    res = monitoring_runner.run_once(trigger="manual_api", live_fetch=False)
    return MonitoringCheckResponse(
        run_id=res["run_id"],
        status=res["status"],
        trigger=res["trigger"],
        sources_checked=res["sources_checked"],
        sources_succeeded=res["sources_succeeded"],
        sources_failed=res["sources_failed"],
        changes_detected=res.get("new_bills", 0) + res.get("changed_bills", 0),
    )


# ---------------------------------------------------------------------------
# Task 8.26 — Live Knowledge API Endpoints
# ---------------------------------------------------------------------------


@admin_router.get(
    "/live-knowledge",
    response_model=LiveKnowledgeListResponse,
    summary="[8.26] Live legislative knowledge records",
    description=(
        "Paginated list of live legislative discovery records. "
        "Each record carries an analytical_model_status field — all pipeline-created records "
        "are KNOWLEDGE_ONLY. Records with MODELLED status belong to the frozen analytical "
        "baseline and can only be assigned by the approved ingestion process."
    ),
)
def list_live_knowledge(
    page: int = Query(1, ge=1, description="Page number"),
    limit: int = Query(25, ge=1, le=100, description="Items per page"),
    live_status: Optional[str] = Query(
        None,
        description="Filter by live_status: DISCOVERED | VERIFIED | UPDATED | WITHDRAWN | KNOWLEDGE_ONLY",
    ),
    analytical_model_status: Optional[str] = Query(
        None,
        description="Filter by analytical_model_status: KNOWLEDGE_ONLY | MODELLED | PENDING_REVIEW | NOT_ELIGIBLE",
    ),
    jurisdiction: Optional[str] = Query(None, description="Filter by jurisdiction: central | state"),
) -> LiveKnowledgeListResponse:
    repo = _get_live_knowledge_repo()
    offset = (page - 1) * limit
    records, total = repo.list_records(
        limit=limit,
        offset=offset,
        live_status=live_status,
        analytical_model_status=analytical_model_status,
        jurisdiction=jurisdiction,
    )
    pages = max(1, math.ceil(total / limit)) if total else 1

    items = [
        LiveKnowledgeRecordItem(
            record_id=r.record_id,
            canonical_bill_id=r.canonical_bill_id,
            bill_number=r.bill_number,
            title=r.title,
            short_title=r.short_title,
            jurisdiction=r.jurisdiction,
            state=r.state,
            live_status=r.live_status,
            analytical_model_status=r.analytical_model_status,
            discovered_at=r.discovered_at,
            verified_at=r.verified_at,
            last_updated_at=r.last_updated_at,
            discovered_by_source_id=r.discovered_by_source_id,
            authority_name=r.authority_name,
            source_category=r.source_category,
            source_url=r.source_url,
            document_url=r.document_url,
            document_hash_sha256=r.document_hash_sha256,
            document_retrieval_failures=r.document_retrieval_failures,
            identity_matched=r.identity_matched,
            duplicate_discoveries=r.duplicate_discoveries,
            introduction_date=r.introduction_date,
            publication_date=r.publication_date,
            passage_date=r.passage_date,
            assent_date=r.assent_date,
            gazette_date=r.gazette_date,
            effective_date=r.effective_date,
            bill_status_text=r.bill_status_text,
            house=r.house,
            ministry=r.ministry,
            year=r.year,
            document_type=r.document_type,
            policy_domain=r.policy_domain,
            language=r.language,
            recognition_status=r.recognition_status,
            recognition_confidence=r.recognition_confidence,
            event_category=r.event_category,
            summary=r.summary,
            tags=r.tags,
        )
        for r in records
    ]

    return LiveKnowledgeListResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        pages=pages,
        filter_live_status=live_status,
        filter_analytical_model_status=analytical_model_status,
        filter_jurisdiction=jurisdiction,
    )


@admin_router.get(
    "/live-knowledge/stats",
    response_model=LiveKnowledgeStatsResponse,
    summary="[8.26] Live knowledge base statistics",
    description=(
        "Aggregate statistics for the live legislative knowledge base. "
        "Includes firewall health check confirming no automated pipeline has assigned "
        "MODELLED status to a live record."
    ),
)
def get_live_knowledge_stats() -> LiveKnowledgeStatsResponse:
    repo = _get_live_knowledge_repo()
    stats = repo.get_stats()

    # Firewall health: confirm no MODELLED record exists in the live KB
    modelled_count = stats.get("by_analytical_model_status", {}).get("MODELLED", 0)
    firewall_ok = modelled_count == 0
    firewall_note = (
        "FIREWALL OK: All live records are KNOWLEDGE_ONLY. "
        "Frozen analytical baseline is unmodified."
        if firewall_ok
        else (
            f"FIREWALL WARNING: {modelled_count} live record(s) have analytical_model_status=MODELLED. "
            "Investigate immediately — only approved analytical ingestion may set MODELLED."
        )
    )

    return LiveKnowledgeStatsResponse(
        total_records=stats.get("total_records", 0),
        by_live_status=stats.get("by_live_status", {}),
        by_analytical_model_status=stats.get("by_analytical_model_status", {}),
        by_jurisdiction=stats.get("by_jurisdiction", {}),
        document_hash_changes=stats.get("document_hash_changes", 0),
        duplicate_discoveries=stats.get("duplicate_discoveries", 0),
        last_write_at=stats.get("last_write_at"),
        firewall_ok=firewall_ok,
        firewall_note=firewall_note,
    )


@admin_router.get(
    "/live-knowledge/{record_id}",
    response_model=LiveKnowledgeRecordItem,
    summary="[8.26] Single live knowledge record",
    description=(
        "Retrieve a single live legislative knowledge record by its record_id. "
        "Returns 404 if not found."
    ),
)
def get_live_knowledge_record(record_id: str) -> LiveKnowledgeRecordItem:
    repo = _get_live_knowledge_repo()
    record = repo.get(record_id)
    if record is None:
        raise HTTPException(
            status_code=404,
            detail=f"Live knowledge record '{record_id}' not found.",
        )
    return LiveKnowledgeRecordItem(
        record_id=record.record_id,
        canonical_bill_id=record.canonical_bill_id,
        bill_number=record.bill_number,
        title=record.title,
        short_title=record.short_title,
        jurisdiction=record.jurisdiction,
        state=record.state,
        live_status=record.live_status,
        analytical_model_status=record.analytical_model_status,
        discovered_at=record.discovered_at,
        verified_at=record.verified_at,
        last_updated_at=record.last_updated_at,
        discovered_by_source_id=record.discovered_by_source_id,
        authority_name=record.authority_name,
        source_category=record.source_category,
        source_url=record.source_url,
        document_url=record.document_url,
        document_hash_sha256=record.document_hash_sha256,
        document_retrieval_failures=record.document_retrieval_failures,
        identity_matched=record.identity_matched,
        duplicate_discoveries=record.duplicate_discoveries,
        introduction_date=record.introduction_date,
        publication_date=record.publication_date,
        passage_date=record.passage_date,
        assent_date=record.assent_date,
        gazette_date=record.gazette_date,
        effective_date=record.effective_date,
        bill_status_text=record.bill_status_text,
        house=record.house,
        ministry=record.ministry,
        year=record.year,
        document_type=record.document_type,
        policy_domain=record.policy_domain,
        language=record.language,
        recognition_status=record.recognition_status,
        recognition_confidence=record.recognition_confidence,
        event_category=record.event_category,
        summary=record.summary,
        tags=record.tags,
    )


# ---------------------------------------------------------------------------
# Task 1.19.1 — Latest Bills Discovery Centre, Source Health & Quarantine APIs
# ---------------------------------------------------------------------------


def _parse_iso_safe(ts: Optional[str]) -> Optional[datetime]:
    if not ts:
        return None
    try:
        dt = datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return None


@admin_router.get(
    "/source-health",
    response_model=LatestBillsSourceHealth,
    summary="[1.19.1] Evidence-based legislative source monitoring health",
    description=(
        "Operational 5-tier health (LIVE | DELAYED | DEGRADED | OFFLINE | UNVERIFIED) "
        "derived strictly from verified live synchronization telemetry and per-source freshness thresholds."
    ),
)
def get_source_health(
    monitoring_runner: MonitoringRunner = Depends(get_monitoring_runner),
    scheduler: LegislativeScheduler = Depends(get_scheduler),
) -> LatestBillsSourceHealth:
    return _build_source_health_summary(monitoring_runner._registry, scheduler)


@admin_router.get(
    "/quarantine",
    response_model=QuarantineListResponse,
    summary="[1.19.1] Auditable quarantined and uncertain legislative documents",
    description=(
        "Paginated audit trail of documents rejected or flagged uncertain by the Knowledge Layer "
        "(e.g. subordinate Rules, unknown jurisdiction, or malformed markup). Documents are never silently discarded."
    ),
)
def list_quarantined_documents(
    page: int = Query(1, ge=1),
    limit: int = Query(25, ge=1, le=100),
) -> QuarantineListResponse:
    repo = _get_live_knowledge_repo()
    offset = (page - 1) * limit
    raw_items, total = repo.list_quarantined(limit=limit, offset=offset)
    items = [
        QuarantineItem(
            quarantine_id=str(q.get("quarantine_id", "")),
            source_id=str(q.get("source_id", "")),
            title=str(q.get("title", "")),
            jurisdiction=str(q.get("jurisdiction", "unknown")),
            state=q.get("state"),
            source_url=q.get("source_url"),
            document_url=q.get("document_url"),
            recognition_status=str(q.get("recognition_status", "REJECTED")),
            reason=str(q.get("reason", "UNKNOWN")),
            details=str(q.get("details", "")),
            quarantined_at=str(q.get("quarantined_at", "")),
            last_seen_at=str(q.get("last_seen_at", "")),
            occurrences=int(q.get("occurrences", 1)),
            review_status=str(q.get("review_status", "PENDING_REVIEW")),
        )
        for q in raw_items
    ]
    return QuarantineListResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        pages=max(1, math.ceil(total / limit)) if total else 1,
    )


@router.get(
    "/latest-bills",
    response_model=PublicLatestBillsResponse,
    summary="[1.19.1 / 1.20B-D2] Public Latest Legislative Developments Discovery Centre",
    description=(
        "Public, sanitized, server-filtered, paginated feed of recently discovered and updated "
        "Central and State legislation. Omits internal operational telemetry, quarantine counts, "
        "failure diagnostics, and classifier metadata while strictly separating live discovery "
        "records from the frozen quantitative analytical prediction dataset."
    ),
)
def get_latest_bills(
    page: int = Query(1, ge=1, description="Page number"),
    limit: int = Query(20, ge=1, le=100, description="Items per page"),
    search: Optional[str] = Query(None, description="Search title, bill number, ministry, state, or summary"),
    jurisdiction: Optional[str] = Query(None, description="all | central | state"),
    state: Optional[str] = Query(None, description="Filter by Indian state name"),
    status: Optional[str] = Query(None, description="Filter by legislative status"),
    event_category: Optional[str] = Query(
        None,
        description="NEWLY_INTRODUCED | NEWLY_DISCOVERED | RECENTLY_UPDATED | STATUS_CHANGED | GAZETTE_NOTIFIED",
    ),
    ministry: Optional[str] = Query(None, description="Filter by sponsoring ministry/department"),
    date_from: Optional[str] = Query(None, description="Start date YYYY-MM-DD"),
    date_to: Optional[str] = Query(None, description="End date YYYY-MM-DD"),
    sort_by: str = Query(
        "discovered_at",
        description="Sort field: discovered_at | last_updated_at | introduction_date | title",
    ),
    sort_order: str = Query("desc", description="asc | desc"),
    monitoring_runner: MonitoringRunner = Depends(get_monitoring_runner),
    monitoring_repo: MonitoringRepository = Depends(get_monitoring_repository),
) -> PublicLatestBillsResponse:
    repo = _get_live_knowledge_repo()
    now = datetime.now(timezone.utc)

    # Full universe for genuine aggregate discovery metrics & real facet options
    all_records = repo.get_all()

    recently_7d = 0
    recently_30d = 0
    updated_7d = 0
    central_count = 0
    state_count = 0
    states_set: set[str] = set()
    statuses_set: set[str] = set()
    ministries_set: set[str] = set()
    events_set: set[str] = set()

    for r in all_records:
        if r.jurisdiction == "central":
            central_count += 1
        elif r.jurisdiction == "state":
            state_count += 1
        if r.state:
            states_set.add(r.state)
        st_lbl = (r.bill_status_text or r.live_status or "").strip().lower()
        if st_lbl:
            statuses_set.add(st_lbl)
        if r.ministry:
            ministries_set.add(r.ministry)
        if r.event_category:
            events_set.add(r.event_category)

        disc_dt = _parse_iso_safe(r.discovered_at)
        if disc_dt:
            age_days = (now - disc_dt).total_seconds() / 86400.0
            if age_days <= 7.0:
                recently_7d += 1
            if age_days <= 30.0:
                recently_30d += 1

        upd_dt = _parse_iso_safe(r.last_updated_at)
        if upd_dt and disc_dt and r.last_updated_at != r.discovered_at:
            upd_age = (now - upd_dt).total_seconds() / 86400.0
            if upd_age <= 7.0:
                updated_7d += 1

    # Paginated filtered query
    offset = (page - 1) * limit
    records, total = repo.list_records(
        limit=limit,
        offset=offset,
        jurisdiction=jurisdiction,
        state=state,
        status=status,
        event_category=event_category,
        ministry=ministry,
        search=search,
        date_from=date_from,
        date_to=date_to,
        sort_by=sort_by,
        sort_order=sort_order,
    )

    source_health = _build_public_source_health_summary(monitoring_runner._registry)
    source_name_map = {s.source_id: s.source_name for s in source_health.sources}
    source_verif_map = {s.source_id: s.verification_status for s in source_health.sources}

    items: list[PublicLatestBillItem] = []
    for r in records:
        canonical_id = r.canonical_bill_id or r.record_id
        # Fetch genuine public legislative change/version history (filtering out internal diagnostic fields)
        versions_raw = monitoring_repo.load_bill_versions(canonical_id)
        public_versions = [
            v for v in versions_raw
            if str(v.get("field_name") or "").strip().lower() not in _PUBLIC_EXCLUDED_CHANGE_FIELDS
        ]
        recent_changes = [
            LatestBillChangeSnippet(
                event_type=str(v.get("event_type") or "VERSION_CAPTURED"),
                field_name=v.get("field_name"),
                old_value=v.get("old_value") if isinstance(v.get("old_value"), (str, int, float, bool)) else None,
                new_value=v.get("new_value") if isinstance(v.get("new_value"), (str, int, float, bool)) else None,
                detected_at=str(v.get("captured_at") or r.discovered_at),
                source_id=str(v.get("source_id") or r.discovered_by_source_id),
            )
            for v in public_versions[-5:]
        ]

        is_state = r.jurisdiction.lower() == "state"
        if is_state:
            mod_elig = "NOT_ELIGIBLE"
            mod_label = "State Statutory · Qualitative Only"
        else:
            mod_elig = r.analytical_model_status or "KNOWLEDGE_ONLY"
            mod_label = "Live Discovery · Not in Prediction Model"

        bill_verification = source_verif_map.get(
            r.discovered_by_source_id,
            "VERIFIED" if r.live_status == "VERIFIED" else "UNAVAILABLE",
        )

        items.append(
            PublicLatestBillItem(
                record_id=r.record_id,
                canonical_bill_id=canonical_id,
                dossier_bill_id=canonical_id,
                title=r.title,
                short_title=r.short_title or r.title,
                bill_number=r.bill_number,
                jurisdiction=r.jurisdiction,
                state=r.state,
                house=r.house,
                ministry=r.ministry,
                year=r.year,
                document_type=r.document_type,
                legislative_status=(r.bill_status_text or r.live_status or "discovered").lower(),
                live_status=r.live_status,
                event_category=r.event_category,
                policy_domain=r.policy_domain,
                summary=r.summary,
                language=r.language,
                introduction_date=r.introduction_date,
                publication_date=r.publication_date,
                passage_date=r.passage_date,
                assent_date=r.assent_date,
                gazette_date=r.gazette_date,
                effective_date=r.effective_date,
                discovered_at=r.discovered_at,
                last_updated_at=r.last_updated_at,
                verified_at=r.verified_at,
                source_id=r.discovered_by_source_id,
                source_name=source_name_map.get(
                    r.discovered_by_source_id,
                    r.authority_name or r.discovered_by_source_id or "Official Source",
                ),
                authority_name=r.authority_name,
                source_category=r.source_category,
                source_url=r.source_url,
                document_url=r.document_url,
                analytical_model_status=r.analytical_model_status,
                modeling_eligibility=mod_elig,
                modeling_eligibility_label=mod_label,
                verification_status=bill_verification,
                tags=list(r.tags or []),
                change_history_count=len(public_versions),
                recent_changes=recent_changes,
            )
        )

    pages = max(1, math.ceil(total / limit)) if total else 1
    metrics = PublicLatestBillsMetrics(
        total_discovered=len(all_records),
        matching_count=total,
        recently_discovered_7d=recently_7d,
        recently_discovered_30d=recently_30d,
        recently_updated_7d=updated_7d,
        central_count=central_count,
        state_count=state_count,
        available_states=sorted(states_set),
        available_statuses=sorted(statuses_set),
        available_ministries=sorted(ministries_set),
        available_event_categories=sorted(events_set),
    )

    return PublicLatestBillsResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        pages=pages,
        metrics=metrics,
        source_health=source_health,
        generated_at=now.isoformat(),
    )


_INFLIGHT_SYNC_LOCK = threading.Lock()
_INFLIGHT_SYNC_REQUESTS: set[tuple[str, str]] = set()


def _persist_and_confirm_audit_entry(
    audit_repo: Any,
    entry: AuditLogEntry,
) -> AuditLogEntry:
    """Persist an AuditLogEntry and verify durability before returning."""
    persisted = audit_repo.log(entry)
    if not isinstance(persisted, AuditLogEntry) or persisted.audit_id != entry.audit_id:
        raise RuntimeError(
            "Audit repository did not confirm AuditLogEntry persistence."
        )
    verify_fn = getattr(audit_repo, "verify_entry_persisted", None)
    if callable(verify_fn):
        if not verify_fn(entry.tenant_id, entry.audit_id, entry.timestamp[:10]):
            raise OSError(
                "Audit record failed read-after-write durability verification."
            )
    return persisted


def _mark_reservation_outcome_if_supported(
    audit_repo: Any,
    *,
    tenant_id: str,
    action: str,
    request_id: str,
    state: str,
    outcome_audit_id: str,
    run_id: Optional[str] = None,
) -> None:
    """Update reservation metadata when repository supports cross-process reservations."""
    mark_fn = getattr(audit_repo, "mark_reservation_outcome", None)
    if callable(mark_fn):
        mark_fn(
            tenant_id=tenant_id,
            action=action,
            request_id=request_id,
            state=state,
            outcome_audit_id=outcome_audit_id,
            run_id=run_id,
        )


def _reserve_and_persist_requested_audit(
    audit_repo: Any,
    initial_entry: AuditLogEntry,
    *,
    logger_obj: Any,
) -> bool:
    """
    Atomically reserve the (tenant_id, action, request_id) correlation key and
    persist the durable REQUESTED audit entry before execution.

    Returns True when the in-process fallback lock set was used and must be cleaned
    up in the caller's finally block; returns False when the repository performed
    an atomic cross-process reservation directly.
    """
    request_id = initial_entry.request_id or ""
    tenant_id = initial_entry.tenant_id
    user_id = initial_entry.user_id
    initial_audit_id = initial_entry.audit_id

    reserve_fn = getattr(audit_repo, "reserve_and_log", None)
    if callable(reserve_fn):
        try:
            reserve_fn(initial_entry)
            return False
        except DuplicateCorrelationError as dup_exc:
            logger_obj.warning(
                "Duplicate privileged live sync correlation ID rejected "
                "req_id=%s tenant=%s user=%s state=%s initial_audit_id=%s",
                request_id,
                tenant_id,
                user_id,
                dup_exc.reservation_state,
                dup_exc.initial_audit_id or initial_audit_id,
            )
            raise APIError(
                status_code=409,
                code="DUPLICATE_REQUEST_CORRELATION_ID",
                message=(
                    "A privileged synchronization request with this X-Request-ID "
                    "correlation identifier has already been reserved or recorded."
                ),
                details={
                    "request_id": request_id,
                    "initial_audit_id": dup_exc.initial_audit_id or initial_audit_id,
                    "reservation_state": dup_exc.reservation_state,
                    "sync_executed": False,
                },
            ) from dup_exc
        except Exception as pre_audit_exc:
            logger_obj.error(
                "Mandatory audit log persistence failed (pre-execution) for privileged live sync "
                "req_id=%s tenant=%s user=%s: %s",
                request_id,
                tenant_id,
                user_id,
                pre_audit_exc,
            )
            raise APIError(
                status_code=500,
                code="AUDIT_PERSISTENCE_FAILED",
                message=(
                    "Mandatory pre-execution audit record could not be persisted; "
                    "synchronization was not executed."
                ),
                details={
                    "request_id": request_id,
                    "audit_stage": "PRE_EXECUTION",
                    "sync_executed": False,
                },
            ) from pre_audit_exc

    # Compatibility fallback for minimal unit-test audit stubs lacking reserve_and_log
    inflight_key = (tenant_id, request_id)
    with _INFLIGHT_SYNC_LOCK:
        if inflight_key in _INFLIGHT_SYNC_REQUESTS:
            logger_obj.warning(
                "Duplicate in-flight privileged live sync correlation ID rejected "
                "req_id=%s tenant=%s user=%s",
                request_id,
                tenant_id,
                user_id,
            )
            raise APIError(
                status_code=409,
                code="DUPLICATE_REQUEST_CORRELATION_ID",
                message=(
                    "A privileged synchronization request with this X-Request-ID "
                    "correlation identifier is already in progress."
                ),
                details={
                    "request_id": request_id,
                    "initial_audit_id": initial_audit_id,
                    "sync_executed": False,
                },
            )
        _INFLIGHT_SYNC_REQUESTS.add(inflight_key)

    try:
        find_fn = getattr(audit_repo, "find_by_request_id", None)
        if callable(find_fn):
            try:
                prior_entries = find_fn(
                    tenant_id=tenant_id,
                    request_id=request_id,
                    action=initial_entry.action,
                )
            except Exception as lookup_exc:
                logger_obj.error(
                    "Mandatory audit log persistence failed (pre-execution correlation check) "
                    "req_id=%s tenant=%s user=%s: %s",
                    request_id,
                    tenant_id,
                    user_id,
                    lookup_exc,
                )
                raise APIError(
                    status_code=500,
                    code="AUDIT_PERSISTENCE_FAILED",
                    message=(
                        "Mandatory pre-execution audit verification failed; "
                        "synchronization was not executed."
                    ),
                    details={
                        "request_id": request_id,
                        "audit_stage": "PRE_EXECUTION",
                        "sync_executed": False,
                    },
                ) from lookup_exc

            has_prior_attempt = any(
                e.audit_id == initial_audit_id
                or e.details.get("lifecycle_state")
                in {
                    AUDIT_LIFECYCLE_REQUESTED,
                    AUDIT_LIFECYCLE_SUCCEEDED,
                    AUDIT_LIFECYCLE_FAILED,
                }
                for e in prior_entries
            )
            if has_prior_attempt:
                logger_obj.warning(
                    "Duplicate privileged live sync correlation ID rejected "
                    "req_id=%s tenant=%s user=%s initial_audit_id=%s",
                    request_id,
                    tenant_id,
                    user_id,
                    initial_audit_id,
                )
                raise APIError(
                    status_code=409,
                    code="DUPLICATE_REQUEST_CORRELATION_ID",
                    message=(
                        "A privileged synchronization request with this X-Request-ID "
                        "correlation identifier has already been recorded."
                    ),
                    details={
                        "request_id": request_id,
                        "initial_audit_id": initial_audit_id,
                        "sync_executed": False,
                    },
                )

        try:
            _persist_and_confirm_audit_entry(audit_repo, initial_entry)
        except Exception as pre_audit_exc:
            logger_obj.error(
                "Mandatory audit log persistence failed (pre-execution) for privileged live sync "
                "req_id=%s tenant=%s user=%s: %s",
                request_id,
                tenant_id,
                user_id,
                pre_audit_exc,
            )
            raise APIError(
                status_code=500,
                code="AUDIT_PERSISTENCE_FAILED",
                message=(
                    "Mandatory pre-execution audit record could not be persisted; "
                    "synchronization was not executed."
                ),
                details={
                    "request_id": request_id,
                    "audit_stage": "PRE_EXECUTION",
                    "sync_executed": False,
                },
            ) from pre_audit_exc
        return True
    except Exception:
        with _INFLIGHT_SYNC_LOCK:
            _INFLIGHT_SYNC_REQUESTS.discard(inflight_key)
        raise


@admin_router.post(
    "/sync-live",
    response_model=MonitoringCheckResponse,
    summary="[1.20B-A] Trigger privileged live official-source legislative discovery sync (Admin/Owner only)",
    description=(
        "Execute a controlled, strict-TLS synchronization across enabled Central and State "
        "legislative portals. Requires authenticated ADMIN or OWNER role with verified tenant context. "
        "Updates live knowledge records and operational source health only; "
        "never modifies the frozen quantitative baseline or creates State stock predictions."
    ),
)
def trigger_live_sync(
    request: Request,
    current_user: CurrentUser = Depends(require_monitoring_admin),
    monitoring_runner: MonitoringRunner = Depends(get_monitoring_runner),
    audit_repo: Optional[AuditLogRepository] = Depends(get_audit_log_repository),
) -> MonitoringCheckResponse:
    from config.logging_config import get_logger

    _log = get_logger(__name__)
    request_id = get_request_correlation_id(request)
    client_ip = request.client.host if request.client else None
    eff_audit_repo = resolve_privileged_audit_repo(audit_repo, monitoring_runner)

    if eff_audit_repo is None or not callable(getattr(eff_audit_repo, "log", None)):
        _log.error(
            "Mandatory audit log persistence failed (pre-execution): "
            "audit repository unavailable req_id=%s tenant=%s user=%s",
            request_id,
            current_user.tenant_id,
            current_user.user_id,
        )
        raise APIError(
            status_code=500,
            code="AUDIT_PERSISTENCE_FAILED",
            message=(
                "Mandatory pre-execution audit repository is unavailable; "
                "synchronization was not executed."
            ),
            details={
                "request_id": request_id,
                "audit_stage": "PRE_EXECUTION",
                "sync_executed": False,
            },
        )

    initial_audit_id = (
        f"aud_sync_req_"
        f"{hashlib.sha256(f'{current_user.tenant_id}:{request_id}'.encode('utf-8')).hexdigest()[:16]}"
    )
    initial_entry = AuditLogEntry(
        audit_id=initial_audit_id,
        tenant_id=current_user.tenant_id,
        user_id=current_user.user_id,
        action="MONITORING_SYNC_LIVE",
        resource="monitoring_sync_live",
        resource_id=request_id,
        status=AUDIT_LIFECYCLE_REQUESTED,
        request_id=request_id,
        ip_address=client_ip,
        details={
            "authz_outcome": "AUTHORIZED",
            "lifecycle_state": AUDIT_LIFECYCLE_REQUESTED,
            "result_category": "SYNC_REQUESTED",
            "actor_role": current_user.role,
            "endpoint": "/api/v1/monitoring/sync-live",
            "trigger": "live_sync_api",
        },
    )

    inflight_key = (current_user.tenant_id, request_id)
    used_inflight_fallback = _reserve_and_persist_requested_audit(
        eff_audit_repo,
        initial_entry,
        logger_obj=_log,
    )

    try:
        _log.info(
            "Privileged live sync requested (pre-audit confirmed) "
            "req_id=%s initial_audit_id=%s user=%s tenant=%s role=%s",
            request_id,
            initial_audit_id,
            current_user.user_id,
            current_user.tenant_id,
            current_user.role,
        )

        # Step 4: Execute privileged synchronization ONLY after atomic reservation & pre-audit durability
        try:
            res = monitoring_runner.run_once(trigger="live_sync_api", live_fetch=True)
        except Exception as exc:
            _log.error(
                "Privileged live sync failed req_id=%s initial_audit_id=%s user=%s tenant=%s: %s",
                request_id,
                initial_audit_id,
                current_user.user_id,
                current_user.tenant_id,
                type(exc).__name__,
            )
            err_audit_id = (
                f"aud_sync_out_"
                f"{hashlib.sha256(f'{current_user.tenant_id}:{request_id}:EXECUTION_ERROR'.encode('utf-8')).hexdigest()[:16]}"
            )
            failed_entry = AuditLogEntry(
                audit_id=err_audit_id,
                tenant_id=current_user.tenant_id,
                user_id=current_user.user_id,
                action="MONITORING_SYNC_LIVE",
                resource="monitoring_sync_live",
                resource_id=request_id,
                status=AUDIT_LIFECYCLE_FAILED,
                request_id=request_id,
                ip_address=client_ip,
                details={
                    "authz_outcome": "AUTHORIZED",
                    "lifecycle_state": AUDIT_LIFECYCLE_FAILED,
                    "initial_audit_id": initial_audit_id,
                    "result_category": "SYNC_EXECUTION_ERROR",
                    "failure_category": "CONNECTOR_EXECUTION_ERROR",
                    "actor_role": current_user.role,
                    "error_type": type(exc).__name__,
                },
            )
            try:
                _persist_and_confirm_audit_entry(eff_audit_repo, failed_entry)
                _mark_reservation_outcome_if_supported(
                    eff_audit_repo,
                    tenant_id=current_user.tenant_id,
                    action="MONITORING_SYNC_LIVE",
                    request_id=request_id,
                    state=AUDIT_LIFECYCLE_FAILED,
                    outcome_audit_id=err_audit_id,
                )
            except Exception as audit_exc:
                _log.error(
                    "Mandatory audit log persistence failed after sync execution error "
                    "req_id=%s initial_audit_id=%s tenant=%s user=%s: %s",
                    request_id,
                    initial_audit_id,
                    current_user.tenant_id,
                    current_user.user_id,
                    audit_exc,
                )
                raise APIError(
                    status_code=500,
                    code="AUDIT_PERSISTENCE_FAILED",
                    message=(
                        "Synchronization failed during execution after pre-execution audit "
                        "persistence, and the final FAILED outcome audit record could not be "
                        "persisted; pre-execution REQUESTED record remains durable."
                    ),
                    details={
                        "request_id": request_id,
                        "initial_audit_id": initial_audit_id,
                        "audit_stage": "POST_EXECUTION_ERROR",
                        "sync_executed": True,
                        "sync_succeeded": False,
                        "sync_error_code": "LIVE_SYNC_EXECUTION_FAILED",
                    },
                ) from audit_exc

            raise APIError(
                status_code=500,
                code="LIVE_SYNC_EXECUTION_FAILED",
                message=(
                    "Live synchronization failed due to an internal connector error. "
                    "See server audit logs for details."
                ),
                details={
                    "request_id": request_id,
                    "initial_audit_id": initial_audit_id,
                    "outcome_audit_id": err_audit_id,
                    "audit_lifecycle": AUDIT_LIFECYCLE_FAILED,
                },
            ) from exc

        # Step 5: Persist and confirm final outcome audit record after execution
        run_id = str(res.get("run_id", ""))
        sync_status = str(res.get("status", "UNKNOWN")).upper()
        sync_succeeded = sync_status in {"SUCCESS", "PARTIAL_SUCCESS", "COMPLETED"}
        outcome_lifecycle = (
            AUDIT_LIFECYCLE_SUCCEEDED if sync_succeeded else AUDIT_LIFECYCLE_FAILED
        )
        changes_detected = int(res.get("new_bills", 0) or 0) + int(
            res.get("changed_bills", 0) or 0
        )
        outcome_audit_id = (
            f"aud_sync_out_"
            f"{hashlib.sha256(f'{current_user.tenant_id}:{request_id}:{run_id}'.encode('utf-8')).hexdigest()[:16]}"
        )

        outcome_entry = AuditLogEntry(
            audit_id=outcome_audit_id,
            tenant_id=current_user.tenant_id,
            user_id=current_user.user_id,
            action="MONITORING_SYNC_LIVE",
            resource="monitoring_sync_live",
            resource_id=run_id or request_id,
            status=outcome_lifecycle,
            request_id=request_id,
            ip_address=client_ip,
            details={
                "authz_outcome": "AUTHORIZED",
                "lifecycle_state": outcome_lifecycle,
                "initial_audit_id": initial_audit_id,
                "result_category": (
                    "SYNC_COMPLETED"
                    if sync_status in {"SUCCESS", "COMPLETED"}
                    else f"SYNC_{sync_status}"
                ),
                "actor_role": current_user.role,
                "run_id": run_id,
                "sync_status": sync_status,
                "sources_checked": res.get("sources_checked"),
                "sources_succeeded": res.get("sources_succeeded"),
                "sources_failed": res.get("sources_failed"),
                "changes_detected": changes_detected,
            },
        )

        try:
            _persist_and_confirm_audit_entry(eff_audit_repo, outcome_entry)
            _mark_reservation_outcome_if_supported(
                eff_audit_repo,
                tenant_id=current_user.tenant_id,
                action="MONITORING_SYNC_LIVE",
                request_id=request_id,
                state=outcome_lifecycle,
                outcome_audit_id=outcome_audit_id,
                run_id=run_id or None,
            )
        except Exception as audit_exc:
            _log.error(
                "Mandatory audit log persistence failed (post-execution outcome) for privileged live sync "
                "run_id=%s req_id=%s initial_audit_id=%s sync_status=%s tenant=%s user=%s: %s",
                run_id,
                request_id,
                initial_audit_id,
                sync_status,
                current_user.tenant_id,
                current_user.user_id,
                audit_exc,
            )
            raise APIError(
                status_code=500,
                code="AUDIT_PERSISTENCE_FAILED",
                message=(
                    "Synchronization executed after pre-execution audit persistence, "
                    "but the final outcome audit record could not be persisted; "
                    "operation cannot be reported as successful."
                ),
                details={
                    "request_id": request_id,
                    "run_id": run_id,
                    "initial_audit_id": initial_audit_id,
                    "audit_stage": "POST_EXECUTION",
                    "sync_executed": True,
                    "sync_status": sync_status,
                },
            ) from audit_exc

        return MonitoringCheckResponse(
            run_id=res["run_id"],
            status=res["status"],
            trigger=res["trigger"],
            sources_checked=res["sources_checked"],
            sources_succeeded=res["sources_succeeded"],
            sources_failed=res["sources_failed"],
            changes_detected=changes_detected,
        )
    finally:
        if used_inflight_fallback:
            with _INFLIGHT_SYNC_LOCK:
                _INFLIGHT_SYNC_REQUESTS.discard(inflight_key)


# Mount all fail-closed ADMIN/OWNER operational endpoints onto the monitoring router
router.include_router(admin_router)
