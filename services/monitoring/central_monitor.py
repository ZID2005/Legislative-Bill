"""
services/monitoring/central_monitor.py
========================================
Monitor for Central Government legislative sources.

Checks the existing BillRepository AND LiveKnowledgeRepository for known bills,
fetches current listings from official Central sources (when enable_live_fetch=True)
or an injected snapshot function, deduplicates via BillIdentityService, detects
changes, and returns typed ChangeEvent objects.

CRITICAL PROTECTIONS:
- Never modifies training data, prediction records, or backtest records.
- New Central bills are routed to live knowledge/discovery ONLY.
- No automatic re-training or prediction model changes.
- Self-check no-ops NEVER set live_check_performed=True.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Optional

from config.logging_config import get_logger
from config.settings import settings
from schemas.monitoring import ChangeEvent
from services.monitoring.base_monitor import BaseMonitor
from services.monitoring.bill_identity import BillIdentityService, IdentityMatchStatus
from services.monitoring.change_detector import LegislativeChangeDetector
from storage.bill_repository import BillRepository
from storage.live_knowledge_repository import LiveKnowledgeRepository
from utils.text_utils import slugify

logger = get_logger(__name__)


class CentralMonitor(BaseMonitor):
    """
    Monitor for Central Government legislative sources.
    """

    def __init__(
        self,
        source_id: str = "central_lok_sabha",
        bill_repository: Optional[BillRepository] = None,
        live_knowledge_repository: Optional[LiveKnowledgeRepository] = None,
        monitoring_repository: Optional[Any] = None,
        source_snapshot_fn: Optional[Any] = None,
        enable_live_fetch: bool = False,
        max_retries: int = 3,
        retry_delay_seconds: float = 2.0,
        timeout_seconds: int = 60,
    ) -> None:
        super().__init__(
            source_id=source_id,
            max_retries=max_retries,
            retry_delay_seconds=retry_delay_seconds,
            timeout_seconds=timeout_seconds,
        )
        self._repo = bill_repository or BillRepository()
        self._live_repo = live_knowledge_repository
        self._monitoring_repo = monitoring_repository
        self._source_snapshot_fn = source_snapshot_fn
        self._enable_live_fetch = enable_live_fetch
        self._detector = LegislativeChangeDetector()

    def _do_check(self) -> list[ChangeEvent]:
        """
        Check Central sources for new or changed bills.

        Priority:
        1. If source_snapshot_fn is injected (tests / explicit fixtures) -> run diff.
        2. Else if enable_live_fetch=True -> run real official-source HTTP fetcher.
        3. Else -> safe offline self-check (live_check_performed=False so registry
           NEVER falsely marks the source LIVE).
        """
        events: list[ChangeEvent] = []
        current_bills: Optional[list[dict[str, Any]]] = None

        if self._source_snapshot_fn is not None:
            self._last_check_mode = "injected"
            self._last_live_check_performed = False
            try:
                current_bills = self._source_snapshot_fn()
            except Exception as e:
                logger.error("Central source snapshot function failed: %s", e)
                raise
        elif self._enable_live_fetch:
            from services.monitoring.live_fetchers import fetch_live_source

            self._last_check_mode = "live"
            self._last_live_check_performed = True
            self._last_connection_attempted = True
            fetch_res = fetch_live_source(self.source_id, timeout=self.timeout_seconds)
            self._apply_fetch_result_telemetry(fetch_res)
            current_bills = fetch_res.records
        else:
            self._last_check_mode = "self_check"
            self._last_live_check_performed = False
            logger.info(
                "CentralMonitor[%s]: offline self-check only (enable_live_fetch=False); "
                "source will NOT be promoted to LIVE.",
                self.source_id,
            )
            return events

        current_bills = list(current_bills or [])
        self._last_bills_checked = len(current_bills)
        known_bills = self._load_known_bills()
        identity_svc = BillIdentityService(known_bills)

        for current_rec in current_bills:
            rec = dict(current_rec)
            # Only tag jurisdiction when caller supplied central or came from live central fetcher
            if "jurisdiction" not in rec and self._enable_live_fetch:
                rec["jurisdiction"] = "central"

            bill_id = rec.get("bill_id") or rec.get("id") or ""
            if not bill_id and rec.get("title"):
                bill_id = slugify(str(rec["title"]))
            if not bill_id:
                continue

            # Resolve against known bills via BillIdentityService (prevents duplicates on URL/formatting changes)
            candidate_for_match = dict(rec)
            candidate_for_match.setdefault("bill_id", bill_id)
            candidate_for_match.setdefault("jurisdiction", "central")
            match = identity_svc.match_candidate(candidate_for_match)

            if match.is_duplicate and match.matched_bill_id in known_bills:
                matched_id = match.matched_bill_id
                prev = known_bills[matched_id]
                field_events = self._detector.detect(
                    bill_id=matched_id,
                    previous=prev,
                    current=rec,
                    source_id=self.source_id,
                    bill_title=rec.get("title", prev.get("title", "")),
                    jurisdiction="central",
                    source_reference=rec.get("source_url") or rec.get("url"),
                )
                events.extend(field_events)

                pdf_event = self._detector.detect_pdf_change(
                    bill_id=matched_id,
                    old_sha256=prev.get("pdf_sha256"),
                    new_sha256=rec.get("pdf_sha256"),
                    source_id=self.source_id,
                    jurisdiction="central",
                    old_url=prev.get("pdf_url") or prev.get("document_url"),
                    new_url=rec.get("pdf_url") or rec.get("document_url"),
                )
                if pdf_event:
                    events.append(pdf_event)
            elif match.is_uncertain:
                logger.warning(
                    "Central: IDENTITY_UNCERTAIN for candidate %r (%s): %s — quarantining instead of merging.",
                    rec.get("title"),
                    rec.get("bill_number"),
                    match.reason,
                )
                if self._live_repo is not None:
                    self._live_repo.quarantine_record(
                        raw_record=candidate_for_match,
                        reason="IDENTITY_CONFLICT_OR_AMBIGUOUS",
                        recognition_status="UNCERTAIN",
                        source_id=self.source_id,
                        details=match.reason,
                    )
            elif bill_id not in known_bills:
                event = self._detector.detect_new_bill(
                    bill_id=bill_id,
                    current=rec,
                    source_id=self.source_id,
                    jurisdiction=rec.get("jurisdiction", "central"),
                    source_reference=rec.get("source_url") or rec.get("url"),
                )
                events.append(event)
                known_bills[bill_id] = rec
                identity_svc.set_known_bills(known_bills)
                logger.info("Central: NEW_BILL detected — %r", bill_id)

        return events

    def _load_known_bills(self) -> dict[str, dict[str, Any]]:
        """Load known Central bills from BOTH baseline BillRepository and LiveKnowledgeRepository."""
        known: dict[str, dict[str, Any]] = {}
        try:
            bills = self._repo.get_all()
            for bill in bills:
                if hasattr(bill, "to_dict"):
                    d = bill.to_dict()
                elif isinstance(bill, dict):
                    d = dict(bill)
                else:
                    continue
                d.setdefault("jurisdiction", "central")
                bill_id = d.get("bill_id") or d.get("id", "")
                if bill_id:
                    if self._monitoring_repo is not None and hasattr(self._monitoring_repo, "load_baseline_overlay"):
                        overlay = self._monitoring_repo.load_baseline_overlay(bill_id)
                        for k, v in overlay.items():
                            if not k.startswith("_") and v is not None:
                                d[k] = v
                    known[bill_id] = d
        except Exception as e:
            logger.error("Failed to load known Central baseline bills: %s", e)

        if self._live_repo is not None:
            try:
                live_recs, _ = self._live_repo.list_records(limit=2000, jurisdiction="central")
                for lr in live_recs:
                    cid = lr.canonical_bill_id or lr.record_id
                    if cid not in known:
                        extra = lr.extra or {}
                        known[cid] = {
                            "bill_id": cid,
                            "title": lr.title,
                            "bill_number": lr.bill_number,
                            "act_number": extra.get("act_number"),
                            "official_source_id": extra.get("official_source_id"),
                            "year": lr.year,
                            "jurisdiction": lr.jurisdiction,
                            "state": None,
                            "status": lr.bill_status_text or lr.live_status,
                            "introduction_date": lr.introduction_date,
                            "publication_date": lr.publication_date,
                            "passage_date": lr.passage_date,
                            "assent_date": lr.assent_date,
                            "gazette_date": lr.gazette_date,
                            "house": lr.house,
                            "ministry": lr.ministry,
                            "source_url": lr.source_url,
                            "pdf_url": lr.document_url,
                            "pdf_sha256": lr.document_hash_sha256,
                            "summary": lr.summary,
                        }
            except Exception as e:
                logger.warning("Failed to load Central live knowledge records: %s", e)

        return known

    def get_source_id(self) -> str:
        return self.source_id
