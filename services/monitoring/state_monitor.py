"""
services/monitoring/state_monitor.py
======================================
Monitor for Indian State legislative sources.

Wraps the four implemented pilot State adapters (AP, Karnataka, Kerala, Telangana),
compares against BOTH StateKnowledgeRepository (reconciled via
IdentityReconciliationRegistry + non-mutating baseline overlays) and
LiveKnowledgeRepository via BillIdentityService, and emits typed ChangeEvent objects.

CRITICAL PROTECTIONS:
- NEVER creates State market predictions.
- State predictions must remain EXACTLY 0.
- Self-check no-ops NEVER set live_check_performed=True.
- Task 1.20B-A (C-2/C-3): Applies auditable identity reconciliation and
  collision-safe candidate ID allocation without mutating frozen baseline files;
  quarantines IDENTITY_UNCERTAIN collisions instead of hijacking existing bills.
"""

from __future__ import annotations

from typing import Any, Optional

from config.logging_config import get_logger
from schemas.monitoring import ChangeEvent
from services.monitoring.base_monitor import BaseMonitor
from services.monitoring.bill_identity import BillIdentityService
from services.monitoring.change_detector import LegislativeChangeDetector
from services.monitoring.identity_reconciliation import (
    IdentityReconciliationRegistry,
    get_identity_reconciliation_registry,
)
from storage.live_knowledge_repository import LiveKnowledgeRepository
from storage.state_knowledge_repository import StateKnowledgeRepository

logger = get_logger(__name__)

_STATE_SOURCE_MAP: dict[str, str] = {
    "state_andhra_pradesh": "Andhra Pradesh",
    "state_karnataka": "Karnataka",
    "state_kerala": "Kerala",
    "state_telangana": "Telangana",
}


class StateMonitor(BaseMonitor):
    """
    Monitor for a single Indian State legislative source.
    """

    def __init__(
        self,
        source_id: str,
        state_name: Optional[str] = None,
        knowledge_repository: Optional[StateKnowledgeRepository] = None,
        live_knowledge_repository: Optional[LiveKnowledgeRepository] = None,
        monitoring_repository: Optional[Any] = None,
        reconciliation_registry: Optional[IdentityReconciliationRegistry] = None,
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
        self._state_name = state_name or _STATE_SOURCE_MAP.get(source_id, "")
        self._repo = knowledge_repository or StateKnowledgeRepository()
        self._live_repo = live_knowledge_repository
        self._monitoring_repo = monitoring_repository
        self._reconciliation = reconciliation_registry or get_identity_reconciliation_registry()
        self._source_snapshot_fn = source_snapshot_fn
        self._enable_live_fetch = enable_live_fetch
        self._detector = LegislativeChangeDetector()

    def _do_check(self) -> list[ChangeEvent]:
        """
        Check a State legislative source for new or changed bills.

        IMPORTANT: State predictions are NEVER created here.
        """
        events: list[ChangeEvent] = []
        current_bills: Optional[list[dict[str, Any]]] = None

        if self._source_snapshot_fn is not None:
            self._last_check_mode = "injected"
            self._last_live_check_performed = False
            try:
                current_bills = self._source_snapshot_fn()
            except Exception as e:
                logger.error("StateMonitor[%s] source snapshot failed: %s", self.source_id, e)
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
                "StateMonitor[%s]: offline self-check only (enable_live_fetch=False); "
                "source will NOT be promoted to LIVE.",
                self.source_id,
            )
            return events

        current_bills = list(current_bills or [])
        self._last_bills_checked = len(current_bills)
        known_bills = self._load_known_state_bills()
        identity_svc = BillIdentityService(known_bills)

        for current_rec in current_bills:
            rec = dict(current_rec)
            rec.setdefault("jurisdiction", "state")
            rec.setdefault("state", self._state_name)

            bill_id = rec.get("bill_id") or rec.get("id", "")
            title = rec.get("title", "")

            if not bill_id:
                default_id = _make_state_bill_id(self._state_name, rec)
                bill_id = self._reconciliation.allocate_candidate_bill_id(
                    jurisdiction="state",
                    state=self._state_name,
                    rec=rec,
                    default_bill_id=default_id,
                )
            if not bill_id:
                continue

            candidate = dict(rec)
            candidate["bill_id"] = bill_id
            match = identity_svc.match_candidate(candidate)

            if match.is_duplicate and match.matched_bill_id in known_bills:
                matched_id = match.matched_bill_id
                prev = known_bills[matched_id]
                field_events = self._detector.detect(
                    bill_id=matched_id,
                    previous=prev,
                    current=rec,
                    source_id=self.source_id,
                    bill_title=title or prev.get("title", ""),
                    jurisdiction="state",
                    state=self._state_name,
                    source_reference=rec.get("source_url") or rec.get("url"),
                )
                events.extend(field_events)

                pdf_event = self._detector.detect_pdf_change(
                    bill_id=matched_id,
                    old_sha256=prev.get("pdf_sha256"),
                    new_sha256=rec.get("pdf_sha256"),
                    source_id=self.source_id,
                    jurisdiction="state",
                    state=self._state_name,
                    old_url=prev.get("pdf_url") or prev.get("document_url"),
                    new_url=rec.get("pdf_url") or rec.get("document_url"),
                )
                if pdf_event:
                    events.append(pdf_event)
            elif match.is_uncertain:
                # Quarantine ambiguous / conflicting identity instead of hijacking or merging!
                logger.warning(
                    "State[%s]: IDENTITY_UNCERTAIN for candidate %r (%s): %s — quarantining instead of merging.",
                    self._state_name,
                    title,
                    rec.get("bill_number"),
                    match.reason,
                )
                if self._live_repo is not None:
                    self._live_repo.quarantine_record(
                        raw_record=candidate,
                        reason="IDENTITY_CONFLICT_OR_AMBIGUOUS",
                        recognition_status="UNCERTAIN",
                        source_id=self.source_id,
                        details=match.reason,
                    )
            elif bill_id not in known_bills:
                rec["bill_id"] = bill_id
                event = self._detector.detect_new_bill(
                    bill_id=bill_id,
                    current=rec,
                    source_id=self.source_id,
                    jurisdiction="state",
                    state=self._state_name,
                    source_reference=rec.get("source_url") or rec.get("url"),
                )
                events.append(event)
                known_bills[bill_id] = rec
                identity_svc.set_known_bills(known_bills)
                logger.info("State[%s]: NEW_BILL detected — %r", self._state_name, bill_id)

        return events

    def _load_known_state_bills(self) -> dict[str, dict[str, Any]]:
        """
        Load known state bills from BOTH StateKnowledgeRepository (with auditable
        identity reconciliation + non-mutating baseline overlays) and LiveKnowledgeRepository.
        """
        known: dict[str, dict[str, Any]] = {}
        try:
            records = self._repo.get_by_state(self._state_name)
            for rec in records:
                if hasattr(rec, "to_dict"):
                    d = rec.to_dict()
                elif isinstance(rec, dict):
                    d = dict(rec)
                else:
                    continue
                d.setdefault("jurisdiction", "state")
                d.setdefault("state", self._state_name)
                # Normalize baseline `chamber` -> `house` so identical chamber never emits phantom diffs
                if not d.get("house") and d.get("chamber"):
                    d["house"] = d["chamber"]

                bill_id = d.get("bill_id") or d.get("id", "")
                if not bill_id:
                    continue

                # Apply auditable historical identity reconciliation (non-mutating on disk)
                d = self._reconciliation.apply_to_known_record(d)

                # Apply persisted live monitoring baseline overlay (if any) for idempotency
                if self._monitoring_repo is not None and hasattr(self._monitoring_repo, "load_baseline_overlay"):
                    overlay = self._monitoring_repo.load_baseline_overlay(bill_id)
                    for k, v in overlay.items():
                        if not k.startswith("_") and v is not None:
                            d[k] = v

                known[bill_id] = d
        except Exception as e:
            logger.error("Failed to load known State bills for %s: %s", self._state_name, e)

        if self._live_repo is not None:
            try:
                live_recs, _ = self._live_repo.list_records(
                    limit=2000,
                    jurisdiction="state",
                    state=self._state_name,
                )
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
                            "jurisdiction": "state",
                            "state": lr.state or self._state_name,
                            "status": lr.bill_status_text or lr.live_status,
                            "introduction_date": lr.introduction_date,
                            "publication_date": lr.publication_date,
                            "passage_date": lr.passage_date,
                            "assent_date": lr.assent_date,
                            "gazette_date": lr.gazette_date,
                            "house": lr.house,
                            "source_url": lr.source_url,
                            "pdf_url": lr.document_url,
                            "pdf_sha256": lr.document_hash_sha256,
                            "summary": lr.summary,
                        }
            except Exception as e:
                logger.warning("Failed to load State live knowledge records for %s: %s", self._state_name, e)

        return known

    def get_source_id(self) -> str:
        return self.source_id


def _make_state_bill_id(state: str, rec: dict[str, Any]) -> str:
    """Generate a stable ID for a State bill record if none is provided."""
    import re
    from utils.text_utils import slugify
    from utils.state_normalizer import normalize_state

    state_slug = slugify(normalize_state(state) or state)
    bill_num_raw = str(rec.get("bill_number") or "")
    # Avoid extracting a year (e.g. "2026" in "L.A. Bill of 2026") as the bill number
    m_spec = re.search(r"(?:bill\.?\s*no\.?\s*)(\d+)", bill_num_raw, re.IGNORECASE)
    if m_spec:
        clean_num = m_spec.group(1)
    else:
        num_m = re.search(r"(\d+)", bill_num_raw)
        clean_num = num_m.group(1) if num_m and not re.fullmatch(r"20\d{2}", num_m.group(1)) else ""
    year = rec.get("year") or ""
    title = rec.get("title") or ""

    if clean_num and year:
        return f"{state_slug}-vs-bill-{clean_num}-{year}".lower()
    if title:
        return f"{state_slug}-{slugify(str(title))}"[:110]
    return ""
