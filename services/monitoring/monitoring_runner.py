"""
services/monitoring/monitoring_runner.py
==========================================
Legislative Monitoring Run Orchestrator.

Coordinates a complete monitoring run across all enabled sources.
Handles per-source failures gracefully (one failed source does NOT
abort other sources). Creates an auditable MonitoringRun record.

Task 1.19.1 Operational Integrity Guarantees:
- Self-check no-ops NEVER advance last_live_success_at or mark a source LIVE.
- Test-storage isolation: passing a custom temporary MonitoringRepository without
  an explicit SourceRegistry isolates source_registry_state.json automatically.
- Surfaces documents_discovered, documents_processed, documents_quarantined,
  retries_used, and tls_degraded transparently per source.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Optional

from config.logging_config import get_logger
from config.settings import settings
from schemas.monitoring import (
    ChangeEventType,
    MonitoringRun,
    RunStatus,
)
from services.monitoring.base_monitor import BaseMonitor
from services.monitoring.central_monitor import CentralMonitor
from services.monitoring.notification_events import LegislativeEventFeed
from services.monitoring.source_registry import MonitoringSourceRegistry
from services.monitoring.state_monitor import StateMonitor
from services.monitoring.update_processor import UpdateProcessor
from storage.monitoring_repository import MonitoringRepository

logger = get_logger(__name__)

_PROD_STORAGE_ROOT = (Path(settings.PROJECT_ROOT) / "storage").resolve()


def _resolve_isolated_registry(
    monitoring_repo: MonitoringRepository,
    explicit_registry: Optional[MonitoringSourceRegistry],
) -> MonitoringSourceRegistry:
    """Prevent tests using tmp_path MonitoringRepository from mutating production registry state."""
    if explicit_registry is not None:
        return explicit_registry
    m_root = getattr(monitoring_repo, "_root", None)
    if isinstance(m_root, Path):
        try:
            resolved = m_root.resolve()
            if _PROD_STORAGE_ROOT not in resolved.parents and resolved != _PROD_STORAGE_ROOT:
                return MonitoringSourceRegistry(state_path=resolved / "source_registry_state.json")
        except Exception:
            pass
    return MonitoringSourceRegistry()


class MonitoringRunner:
    """
    Orchestrates a complete legislative monitoring run.
    """

    def __init__(
        self,
        source_registry: Optional[MonitoringSourceRegistry] = None,
        monitoring_repo: Optional[MonitoringRepository] = None,
        update_processor: Optional[UpdateProcessor] = None,
        event_feed: Optional[LegislativeEventFeed] = None,
        max_retries: int = 3,
        timeout_seconds: int = 60,
        source_overrides: Optional[dict[str, Any]] = None,
        enable_live_fetch: bool = False,
    ) -> None:
        self._repo = monitoring_repo or MonitoringRepository()
        self._registry = _resolve_isolated_registry(self._repo, source_registry)
        self._processor = update_processor or UpdateProcessor(monitoring_repo=self._repo)
        self._event_feed = event_feed or LegislativeEventFeed(
            events_dir=self._repo._root / "notification_events"
        )
        self._max_retries = max_retries
        self._timeout_seconds = timeout_seconds
        self._source_overrides: dict[str, Any] = source_overrides or {}
        self._enable_live_fetch = enable_live_fetch

    def run_once(
        self,
        trigger: str = "manual",
        live_fetch: Optional[bool] = None,
    ) -> dict[str, Any]:
        """
        Execute a single monitoring run across all enabled sources.
        """
        use_live = self._enable_live_fetch if live_fetch is None else bool(live_fetch)
        run = MonitoringRun(trigger=trigger)
        logger.info(
            "Starting monitoring run %s (trigger=%s, live_fetch=%s)",
            run.run_id,
            trigger,
            use_live,
        )

        enabled_sources = self._registry.get_enabled()
        run.sources_checked = len(enabled_sources)

        for source in enabled_sources:
            source_result = self._check_source(
                source.source_id,
                source.jurisdiction,
                enable_live_fetch=use_live,
            )
            run.source_results.append(source_result)

            is_live_verified = bool(source_result.get("live_check_performed"))
            check_mode = source_result.get("check_mode", "self_check")
            # Never let offline self-checks wipe persisted live tls_degraded status
            tls_degraded_arg = (
                source_result.get("tls_degraded", False)
                if check_mode != "self_check"
                else None
            )
            if source_result["success"]:
                run.sources_succeeded += 1
                self._registry.mark_checked(
                    source.source_id,
                    success=True,
                    error=source_result.get("error"),
                    live_check=is_live_verified,
                    check_mode=check_mode,
                    documents_discovered=source_result.get("bills_checked", 0),
                    documents_processed=source_result.get("documents_processed", 0),
                    documents_rejected=source_result.get("documents_rejected", 0),
                    documents_quarantined=source_result.get("documents_quarantined", 0),
                    retries_used=source_result.get("retries_used", 0),
                    tls_degraded=tls_degraded_arg,
                    endpoint_reachable=source_result.get("endpoint_reachable"),
                    tls_verified=source_result.get("tls_verified"),
                    content_retrieved=source_result.get("content_retrieved"),
                    content_extracted=source_result.get("content_extracted"),
                    records_validated=source_result.get("records_validated"),
                    sync_completed=source_result.get("sync_completed"),
                    empty_result_verified=source_result.get("empty_result_verified"),
                    extraction_status=source_result.get("extraction_status"),
                    connector_error=source_result.get("connector_error"),
                )
            else:
                run.sources_failed += 1
                self._registry.mark_checked(
                    source.source_id,
                    success=False,
                    error=source_result.get("error"),
                    live_check=is_live_verified,
                    check_mode=check_mode,
                    retries_used=source_result.get("retries_used", 0),
                    tls_degraded=tls_degraded_arg,
                    endpoint_reachable=source_result.get("endpoint_reachable"),
                    tls_verified=source_result.get("tls_verified"),
                    content_retrieved=source_result.get("content_retrieved"),
                    content_extracted=source_result.get("content_extracted"),
                    records_validated=source_result.get("records_validated"),
                    sync_completed=False,
                    empty_result_verified=False,
                    extraction_status=source_result.get("extraction_status"),
                    connector_error=source_result.get("connector_error"),
                )

            run.new_bills += source_result.get("new_bills", 0)
            run.changed_bills += source_result.get("changed_bills", 0)
            run.document_changes += source_result.get("document_changes", 0)
            run.errors += 1 if not source_result["success"] else 0

        run.mark_complete()
        self._repo.save_run(run)

        logger.info(
            "Monitoring run %s complete: %s | %d new, %d changed, %d doc, %d errors",
            run.run_id,
            run.status.value,
            run.new_bills,
            run.changed_bills,
            run.document_changes,
            run.errors,
        )

        return self._build_summary(run)

    def _check_source(
        self,
        source_id: str,
        jurisdiction: str,
        enable_live_fetch: bool = False,
    ) -> dict[str, Any]:
        """Check a single source, process events, and return operational result."""
        logger.info("Checking source: %s (live=%s)", source_id, enable_live_fetch)

        monitor = self._build_monitor(
            source_id, jurisdiction, enable_live_fetch=enable_live_fetch
        )
        monitor_result = monitor.check_for_updates()

        docs_processed = 0
        docs_quarantined = 0
        docs_rejected = 0

        if monitor_result.success:
            for event in monitor_result.events:
                if event.event_type == ChangeEventType.NO_CHANGE:
                    continue
                proc_res = self._processor.process(event)
                if proc_res.get("quarantined"):
                    docs_quarantined += 1
                    if proc_res.get("quarantine_reason") in (
                        "NON_BILL_SUBORDINATE_RULES",
                        "MALFORMED_OR_EMPTY_TITLE",
                        "MALFORMED_DOCUMENT_CONTENT",
                    ):
                        docs_rejected += 1
                elif proc_res.get("processed"):
                    docs_processed += 1

                if event.event_type != ChangeEventType.ERROR and not proc_res.get("quarantined"):
                    self._event_feed.publish_from_change_event(event)
                    try:
                        from services.alert_pipeline_service import AlertPipelineService
                        AlertPipelineService().process_event(event)
                    except Exception as e:
                        logger.warning(
                            "Alert pipeline dispatch for event %s encountered: %s",
                            event.event_id,
                            e,
                        )

        result = monitor_result.to_dict()
        result["documents_processed"] = docs_processed
        result["documents_quarantined"] = docs_quarantined
        result["documents_rejected"] = docs_rejected
        return result

    def _build_monitor(
        self,
        source_id: str,
        jurisdiction: str,
        enable_live_fetch: bool = False,
    ) -> BaseMonitor:
        """Instantiate the correct monitor for a source."""
        snapshot_fn = self._source_overrides.get(source_id)
        live_repo = getattr(self._processor, "_live_knowledge_repo", None)

        if jurisdiction == "central":
            from storage.bill_repository import BillRepository
            return CentralMonitor(
                source_id=source_id,
                bill_repository=BillRepository(),
                live_knowledge_repository=live_repo,
                monitoring_repository=self._repo,
                source_snapshot_fn=snapshot_fn,
                enable_live_fetch=enable_live_fetch,
                max_retries=self._max_retries,
                timeout_seconds=self._timeout_seconds,
            )
        else:
            from storage.state_knowledge_repository import StateKnowledgeRepository

            state_name = None
            src = self._registry.get(source_id)
            if src:
                state_name = src.state

            return StateMonitor(
                source_id=source_id,
                state_name=state_name,
                knowledge_repository=StateKnowledgeRepository(),
                live_knowledge_repository=live_repo,
                monitoring_repository=self._repo,
                source_snapshot_fn=snapshot_fn,
                enable_live_fetch=enable_live_fetch,
                max_retries=self._max_retries,
                timeout_seconds=self._timeout_seconds,
            )

    def _build_summary(self, run: MonitoringRun) -> dict[str, Any]:
        return {
            "run_id": run.run_id,
            "status": run.status.value
            if isinstance(run.status, RunStatus)
            else str(run.status),
            "trigger": run.trigger,
            "started_at": run.started_at,
            "completed_at": run.completed_at,
            "duration_seconds": run.duration_seconds,
            "sources_checked": run.sources_checked,
            "sources_succeeded": run.sources_succeeded,
            "sources_failed": run.sources_failed,
            "new_bills": run.new_bills,
            "changed_bills": run.changed_bills,
            "document_changes": run.document_changes,
            "errors": run.errors,
            "source_results": run.source_results,
        }

    def get_last_run(self) -> Optional[dict[str, Any]]:
        run = self._repo.get_last_run()
        return run.to_dict() if run else None

    def get_source_statuses(self) -> list[dict[str, Any]]:
        return [s.to_dict() for s in self._registry.get_all()]
